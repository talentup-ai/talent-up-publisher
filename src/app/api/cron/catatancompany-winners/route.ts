import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

/**
 * Read-only flywheel endpoint for `scripts/reels-worker/run-reels.mjs`.
 * Exposes top winning Threads posts (is_winner=true) so proven 0.4s hooks
 * automatically feed Stage 1 research for IG Reels @catatancompany!
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = getSupabaseAdmin();
  const sinceIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

  const { data: winners, error } = await sb
    .from("threads_auto_posts")
    .select("pillar, hook_pattern, root_text, views, replies_count, created_at")
    .eq("status", "published")
    .eq("is_winner", true)
    .gte("created_at", sinceIso)
    .order("views", { ascending: false })
    .limit(5);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const { data: cfg } = await sb
    .from("threads_auto_config")
    .select("strategy_notes")
    .eq("id", 1)
    .maybeSingle();

  const audienceQuestions = String(cfg?.strategy_notes || "")
    .match(/\[AUTO AUDIENCE QUESTIONS\]\n([\s\S]*?)(?:\n{2,}\[AUTO |$)/)?.[1]
    ?.split("\n")
    .map((l) => l.replace(/^-\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 3) ?? [];

  return NextResponse.json({
    ok: true,
    winners: (winners ?? []).map((w) => ({
      pillar: w.pillar,
      hookPattern: w.hook_pattern,
      text: String(w.root_text || "").slice(0, 240),
      views: Number(w.views ?? 0),
      replies: Number(w.replies_count ?? 0),
    })),
    audienceQuestions,
  });
}
