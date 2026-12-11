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

    // Ambil job yang sudah waktunya tayang (scheduled_at <= now)
    // ATAU job YouTube/Facebook yang masih queued agar segera di-native-schedule ke platform aslinya!
    const { data: dueJobs, error } = await sb
      .from("platform_jobs")
      .select("id, platform, scheduled_at")
      .eq("status", "queued")
      .or(`scheduled_at.lte.${nowIso},platform.eq.youtube,platform.eq.facebook`)
      .order("scheduled_at", { ascending: true })
      .limit(8);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Urutkan agar platform sosmed diproses lebih dulu sebelum portfolio_article,
    // sehingga youtube_url dan social_links langsung terisi saat artikel terbit.
    const sortedJobs = [...(dueJobs ?? [])].sort((a, b) => {
      if (a.platform === "portfolio_article" && b.platform !== "portfolio_article") return 1;
      if (a.platform !== "portfolio_article" && b.platform === "portfolio_article") return -1;
      return 0;
    });

    const results = [];
    const startedAt = Date.now();
    for (const job of sortedJobs) {
      // Time-budget guard (25s): cegah 504 timeout Vercel Hobby 60s saat banyak video/platform due bersamaan
      if (results.length > 0 && Date.now() - startedAt > 25_000) {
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
