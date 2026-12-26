import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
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

    // Ambil job jatuh tempo (scheduled_at <= now):
    // - status queued
    // - status processing yang macet >10 menit (mis. timeout Vercel)
    // - status failed karena IG/Threads masih transcoding ("masih memproses") agar auto-retry tanpa upload ulang
    const { data: dueJobs, error } = await sb
      .from("platform_jobs")
      .select("id, platform, scheduled_at")
      .lte("scheduled_at", nowIso)
      .or(
        [
          "status.eq.queued",
          `and(status.eq.processing,locked_at.lt.${staleLockBefore})`,
          "and(status.eq.failed,error_message.ilike.*masih memproses*)",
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
    // Jalankan seluruh job sosial media secara paralel agar semua platform langsung terproses
    // dalam 1 kali cron run (tidak tertahan berurutan hingga dini hari).
    const socialOutcomes = await Promise.allSettled(
      socialJobs.map(async (job) => {
        const outcome = await executePlatformJob(job.id);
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

    // Jalankan portfolio_article setelah job sosial selesai agar social_links terisi
    for (const job of articleJobs) {
      if (Date.now() - startedAt > 45_000) {
        break;
      }
      const outcome = await executePlatformJob(job.id);
      results.push({ ...outcome, platform: job.platform });
    }

    return NextResponse.json({
      ok: true,
      processed: results.length,
      results,
      timestamp: nowIso,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron execution failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
