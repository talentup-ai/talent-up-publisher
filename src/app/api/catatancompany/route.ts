import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getCatatanAutoConfig } from "@/lib/catatancompany-engine";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const [config, tokenRes, igTokenRes, postsRes, evalsRes] = await Promise.all([
      getCatatanAutoConfig(),
      sb
        .from("oauth_tokens")
        .select("provider, account_name, expires_at, updated_at")
        .eq("provider", "threads_catatancompany")
        .maybeSingle(),
      sb
        .from("oauth_tokens")
        .select("provider, account_name, expires_at, updated_at")
        .eq("provider", "meta_catatancompany")
        .maybeSingle(),
      sb
        .from("threads_auto_posts")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(40),
      sb
        .from("threads_auto_evaluations")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(10),
    ]);

    return NextResponse.json({
      config,
      connectedAccount: tokenRes.data ?? null,
      igConnectedAccount: igTokenRes.data ?? null,
      posts: postsRes.data ?? [],
      evaluations: evalsRes.data ?? [],
      envReady: {
        threads: Boolean(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET),
        meta: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
        gemini: Boolean(process.env.GEMINI_API_KEY),
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat data @catatancompany.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      enabled?: boolean;
      daily_post_limit?: number;
      soft_sell_ratio?: number;
      explore_ratio?: number;
      bio_url?: string;
      kpi_target_views?: number;
      kpi_step_pct?: number;
      ig_feed_enabled?: boolean;
      ig_daily_limit?: number;
      strategy_notes?: string;
    };

    const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
    const sb = getSupabaseAdmin();
    const payload = {
      id: 1,
      account_provider: "threads_catatancompany",
      enabled: Boolean(body.enabled),
      daily_post_limit: clamp(Math.round(Number(body.daily_post_limit ?? 5)), 1, 20),
      soft_sell_ratio: clamp(Number(body.soft_sell_ratio ?? 0.2), 0, 1),
      explore_ratio: clamp(Number(body.explore_ratio ?? 0.2), 0, 1),
      bio_url: (
        body.bio_url ??
        "https://nugrohoamdalportfolio.dpdns.org/bio/?utm_source=catatancompany&utm_medium=bio"
      ).trim(),
      kpi_target_views: clamp(Math.round(Number(body.kpi_target_views ?? 700)), 50, 1000000),
      kpi_step_pct: clamp(Math.round(Number(body.kpi_step_pct ?? 10)), 5, 50),
      ig_feed_enabled: Boolean(body.ig_feed_enabled ?? false),
      ig_daily_limit: clamp(Math.round(Number(body.ig_daily_limit ?? 2)), 0, 10),
      strategy_notes: (body.strategy_notes ?? "").trim(),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await sb
      .from("threads_auto_config")
      .upsert(payload, { onConflict: "id" })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, config: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan konfigurasi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
