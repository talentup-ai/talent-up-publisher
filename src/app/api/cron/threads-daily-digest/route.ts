import { NextResponse } from "next/server";
import { isAuthenticated, verifyCronSecret } from "@/lib/auth";
import { publishLinkedInTextPost } from "@/lib/publishers/linkedin";
import { publishThreadsChain } from "@/lib/publishers/threads";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import {
  determineCtaMode,
  fetchCareerNewsCandidates,
  formatDigestForLinkedIn,
  generateDailyThreadsDigest,
  getJakartaDateString,
} from "@/lib/threads-digest";

export const maxDuration = 60;

export async function POST(request: Request) {
  const authorizedByCron = verifyCronSecret(request.headers.get("authorization"));
  const authorizedBySession = authorizedByCron ? true : await isAuthenticated();

  if (!authorizedBySession) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sb = getSupabaseAdmin();
  const digestDate = getJakartaDateString();

  try {
    // Idempotency guard: maksimal 1x post per hari WIB
    const { data: existing } = await sb
      .from("threads_daily_digests")
      .select("id, status, root_thread_id, permalink")
      .eq("digest_date", digestDate)
      .maybeSingle();

    if (existing?.status === "published") {
      return NextResponse.json({
        ok: true,
        skipped: true,
        digestDate,
        rootThreadId: existing.root_thread_id,
        permalink: existing.permalink,
      });
    }

    const [candidates, ctaMode] = await Promise.all([
      fetchCareerNewsCandidates(),
      determineCtaMode(),
    ]);

    const todayLabel = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      dateStyle: "full",
    }).format(new Date());

    const digest = await generateDailyThreadsDigest({
      candidates,
      ctaMode,
      todayLabel,
    });

    const threadsToken = await getDecryptedOAuthToken("threads");
    let published: { rootId: string | null; permalink: string | null } = {
      rootId: null,
      permalink: null,
    };
    const threadsSkipped = !threadsToken;

    if (!threadsSkipped) {
      const res = await publishThreadsChain([digest.rootHook, ...digest.replies]);
      published = { rootId: res.rootId, permalink: res.permalink ?? null };
    }

    // Cross-post non-blocking ke LinkedIn (keyword "thread"/"threads" otomatis diganti "LinkedIn")
    let linkedinResult:
      | { ok: true; postUrn: string; url: string }
      | { ok: false; error: string };
    try {
      const liText = formatDigestForLinkedIn(digest.rootHook, digest.replies);
      const li = await publishLinkedInTextPost(liText);
      linkedinResult = { ok: true, postUrn: li.postUrn, url: li.externalUrl };
    } catch (liErr) {
      linkedinResult = {
        ok: false,
        error: liErr instanceof Error ? liErr.message : "LinkedIn cross-post gagal.",
      };
      console.error("[threads-daily-digest] LinkedIn cross-post gagal:", linkedinResult.error);
    }

    const { error: upsertErr } = await sb.from("threads_daily_digests").upsert(
      {
        digest_date: digestDate,
        cta_mode: ctaMode,
        root_thread_id: published.rootId,
        permalink: published.permalink,
        root_text: digest.rootHook,
        replies_json: digest.replies,
        source_links: candidates.map((c) => c.link),
        source_titles: candidates.map((c) => c.title),
        status: "published",
        error_message: threadsSkipped ? "Threads akun utama (Talent Hub) belum terhubung (LinkedIn tetap jalan)." : null,
      },
      { onConflict: "digest_date" }
    );

    if (upsertErr) {
      console.error("[threads-daily-digest] gagal simpan log DB:", upsertErr.message);
    }

    return NextResponse.json({
      ok: true,
      digestDate,
      ctaMode,
      usedFallbackEvergreen: digest.usedFallbackEvergreen,
      newsCount: candidates.length,
      replyCount: digest.replies.length,
      threadsSkipped,
      rootThreadId: published.rootId,
      permalink: published.permalink,
      linkedin: linkedinResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Threads daily digest gagal.";
    await sb.from("threads_daily_digests").upsert(
      {
        digest_date: digestDate,
        cta_mode: "organic",
        root_text: "",
        replies_json: [],
        status: "failed",
        error_message: message,
      },
      { onConflict: "digest_date" }
    );
    return NextResponse.json({ error: message, digestDate }, { status: 500 });
  }
}
