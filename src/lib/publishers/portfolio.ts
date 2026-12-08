import { generateArticleFromVideo } from "@/lib/ai-article";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { ArticleDraft, PlatformJobRow, PublishInput, PublishResult } from "@/lib/types";

const DEFAULT_PORTFOLIO_PUBLISH_URL =
  "https://backend-assistant-one.vercel.app/api/articles/publish";

function getPortfolioConfig() {
  const url = process.env.PORTFOLIO_PUBLISH_URL?.trim() || DEFAULT_PORTFOLIO_PUBLISH_URL;
  const secret = (
    process.env.PORTFOLIO_API_SECRET ||
    process.env.UntukSosmedPintar ||
    ""
  ).trim();
  if (!secret) {
    throw new Error(
      "PORTFOLIO_API_SECRET belum dikonfigurasi di .env / Vercel (samakan dengan secret di backend-assistant)."
    );
  }
  return { url, secret };
}

async function collectSocialLinks(postId: string): Promise<{
  youtube_url?: string;
  social_links: Record<string, string>;
}> {
  const sb = getSupabaseAdmin();
  const { data: jobs } = await sb
    .from("platform_jobs")
    .select("platform, external_url, status")
    .eq("post_id", postId);

  let youtube_url: string | undefined;
  const social_links: Record<string, string> = {};

  for (const j of (jobs ?? []) as Array<Pick<PlatformJobRow, "platform" | "external_url" | "status">>) {
    const link = j.external_url?.trim();
    if (!link) continue;
    if (j.platform === "youtube") {
      youtube_url = link;
    } else if (
      j.platform === "instagram" ||
      j.platform === "linkedin" ||
      j.platform === "tiktok" ||
      j.platform === "facebook"
    ) {
      social_links[j.platform] = link;
    }
  }

  return { youtube_url, social_links };
}

async function sendToPortfolioEndpoint(params: {
  article: ArticleDraft;
  youtube_url?: string;
  social_links: Record<string, string>;
  published_at: string;
}) {
  const { url, secret } = getPortfolioConfig();

  const payload: Record<string, unknown> = {
    title: params.article.title,
    slug: params.article.slug,
    summary: params.article.summary,
    content_markdown: params.article.content_markdown,
    faqs: params.article.faqs,
    tags: params.article.tags,
    social_links: params.social_links,
    published_at: params.published_at,
  };
  if (params.youtube_url) {
    payload.youtube_url = params.youtube_url;
  }

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    action?: "published" | "updated";
    slug?: string;
    url?: string;
    commit_sha?: string;
    error?: string;
    message?: string;
  };

  if (!res.ok || !data.ok) {
    throw new Error(
      `Portfolio API gagal (HTTP ${res.status}): ${data.error || data.message || res.statusText}`
    );
  }

  return data;
}

export async function publishPortfolioArticle(input: PublishInput): Promise<PublishResult> {
  const sb = getSupabaseAdmin();

  // 1. Gunakan article_draft yang sudah di-generate, atau auto-generate dari video sekarang
  let article: ArticleDraft | null = input.post.article_draft;
  if (!article || !article.title || !article.content_markdown) {
    article = await generateArticleFromVideo({
      videoUrl: input.post.video_url,
      caption: input.caption,
      fileName: input.post.file_name,
    });

    await sb.from("posts").update({ article_draft: article }).eq("id", input.post.id);
  }

  // 2. Kumpulkan link YouTube & sosmed lain yang sudah terbit untuk video ini
  const { youtube_url, social_links } = await collectSocialLinks(input.post.id);

  // 3. Kirim ke endpoint backend-assistant (idempotent upsert berdasarkan slug)
  const publishedAt = new Date(input.job.scheduled_at || Date.now()).toISOString();
  const data = await sendToPortfolioEndpoint({
    article,
    youtube_url,
    social_links,
    published_at: publishedAt,
  });

  const canonicalUrl =
    data.url || `https://nugrohoamdalportfolio.dpdns.org/articles/${data.slug || article.slug}/`;

  // 4. Simpan canonical_article_url sebagai official source of truth
  await sb
    .from("posts")
    .update({ canonical_article_url: canonicalUrl })
    .eq("id", input.post.id);

  return {
    status: "published",
    externalId: data.slug || article.slug,
    externalUrl: canonicalUrl,
  };
}

/**
 * Non-blocking upsert: jika artikel portfolio sudah pernah terbit lalu ada link sosmed baru
 * yang selesai tayang belakangan, kirim ulang dengan slug yang sama untuk melengkapi social_links.
 */
export async function syncPortfolioSocialLinksIfPublished(postId: string): Promise<void> {
  try {
    const sb = getSupabaseAdmin();
    const { data: articleJob } = await sb
      .from("platform_jobs")
      .select("id, status, scheduled_at")
      .eq("post_id", postId)
      .eq("platform", "portfolio_article")
      .eq("status", "published")
      .maybeSingle();

    if (!articleJob) return;

    const { data: post } = await sb
      .from("posts")
      .select("article_draft")
      .eq("id", postId)
      .maybeSingle();

    const article = post?.article_draft as ArticleDraft | null;
    if (!article || !article.slug) return;

    const { youtube_url, social_links } = await collectSocialLinks(postId);
    await sendToPortfolioEndpoint({
      article,
      youtube_url,
      social_links,
      published_at: new Date(articleJob.scheduled_at || Date.now()).toISOString(),
    });
  } catch (err) {
    // Non-blocking: jangan gagalkan job sosmed jika sync artikel gagal
    console.warn(`[Portfolio sync] non-blocking error untuk post ${postId}:`, err);
  }
}
