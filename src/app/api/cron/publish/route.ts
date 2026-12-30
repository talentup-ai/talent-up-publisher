import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import { runQuickCommentReplies, sendTelegramReport } from "@/lib/catatancompany-engine";
import { executePlatformJob } from "@/lib/publishers";
import { getSupabaseAdmin } from "@/lib/supabase";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    const staleLockBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const retrySince = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

    // Ambil job jatuh tempo (scheduled_at <= now):
    // - status queued
    // - status processing yang macet >10 menit (mis. timeout Vercel)
    // - status failed karena IG/Threads masih transcoding ("masih memproses") dalam 7 hari terakhir
    const { data: dueJobs, error } = await sb
      .from("platform_jobs")
      .select("id, platform, scheduled_at")
      .lte("scheduled_at", nowIso)
      .or(
        [
          "status.eq.queued",
          `and(status.eq.processing,locked_at.lt.${staleLockBefore})`,
          `and(status.eq.failed,error_message.ilike.*masih memproses*,scheduled_at.gte.${retrySince})`,
        ].join(",")
      )
      .order("scheduled_at", { ascending: true })
      .limit(10);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const jobs = dueJobs ?? [];
    const socialJobs = jobs.filter((j) => j.platform !== "portfolio_article");
    const articleJobs = jobs.filter((j) => j.platform === "portfolio_article");

    const startedAt = Date.now();
    // Jalankan seluruh job sosial media secara paralel dengan batas waktu 42 detik
    // agar tidak pernah kena 504 FUNCTION_INVOCATION_TIMEOUT (60 detik Vercel Hobby).
    const socialOutcomes = await Promise.allSettled(
      socialJobs.map(async (job) => {
        const outcome = await executePlatformJob(job.id, {
          timeoutMs: 42_000,
          requeueOnTimeout: true,
        });
        return { ...outcome, platform: job.platform };
      })
    );

    const results = socialOutcomes.map((res, idx) =>
      res.status === "fulfilled"
        ? res.value
        : {
            ok: false,
            jobId: socialJobs[idx].id,
            status: "failed",
            platform: socialJobs[idx].platform,
            error: res.reason instanceof Error ? res.reason.message : "Parallel execution error",
          }
    );

    // Jalankan portfolio_article dengan sisa anggaran hingga 50 detik
    for (const job of articleJobs) {
      const remainingMs = 50_000 - (Date.now() - startedAt);
      if (remainingMs < 5_000) {
        break;
      }
      const outcome = await executePlatformJob(job.id, {
        timeoutMs: remainingMs,
        requeueOnTimeout: true,
      });
      results.push({ ...outcome, platform: job.platform });
    }

    // Kirim alert Telegram jika ada kegagalan permanen (bukan error transcoding sementara)
    const permanentFailures = results.filter(
      (r) =>
        !r.ok &&
        r.status === "failed" &&
        !String(r.error || "").toLowerCase().includes("masih memproses")
    );
    if (permanentFailures.length > 0) {
      const lines = permanentFailures.map(
        (f) => `- ${f.platform}: ${Array.from(String(f.error || "Unknown error")).slice(0, 180).join("")}`
      );
      await sendTelegramReport(
        `ALERT Publish Gagal (${permanentFailures.length} job)\n${lines.join("\n")}\nCek: /queue`
      ).catch(() => {});
    }

    // Pengingat harian H-7 token OAuth (jalan 1x/hari di slot 09:00-09:29 WIB)
    const wibParts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(new Date());
    const wibHour = Number(wibParts.find((p) => p.type === "hour")?.value ?? -1);
    const wibMin = Number(wibParts.find((p) => p.type === "minute")?.value ?? -1);
    if (wibHour === 9 && wibMin < 30) {
      const warnCutoff = Date.now() + 7 * 24 * 60 * 60 * 1000;
      const { data: tokens } = await sb
        .from("oauth_tokens")
        .select("provider, account_name, expires_at")
        .in("provider", ["meta", "meta_catatancompany", "threads", "threads_catatancompany", "linkedin"]);
      const expiring = (tokens ?? []).filter(
        (t) => t.expires_at && new Date(t.expires_at).getTime() <= warnCutoff
      );
      if (expiring.length > 0) {
        const lines = expiring.map((t) => {
          const daysLeft = Math.ceil(
            (new Date(t.expires_at as string).getTime() - Date.now()) / (24 * 60 * 60 * 1000)
          );
          const status = daysLeft <= 0 ? "EXPIRED" : `sisa ${daysLeft} hari`;
          return `- ${t.provider}${t.account_name ? ` (${t.account_name})` : ""}: ${status}`;
        });
        await sendTelegramReport(
          `PENGINGAT Token OAuth Hampir Habis\n${lines.join("\n")}\nReconnect di: /settings`
        ).catch(() => {});
      }
    }

    // Gerbang Jam Pertama: cek cepat komentar baru pada post @catatancompany (< 90 menit)
    // tanpa menambah menit GitHub Actions, hanya jalan jika sisa budget >= 15 detik.
    let firstHourRepliesSent = 0;
    if (process.env.GEMINI_API_KEY && 50_000 - (Date.now() - startedAt) >= 15_000) {
      try {
        const replyCheck = await runQuickCommentReplies(3, {
          windowMinutes: 90,
          maxPosts: 3,
          alertOnReadError: false,
        });
        firstHourRepliesSent = replyCheck.sent;
      } catch {
        // Non-blocking: jangan ganggu alur publish utama
      }
    }

    return NextResponse.json({
      ok: true,
      processed: results.length,
      firstHourRepliesSent,
      results,
      timestamp: nowIso,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron execution failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
