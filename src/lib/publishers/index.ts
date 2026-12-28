import { deleteR2Objects } from "@/lib/r2";
import { getAppSettings, getSupabaseAdmin } from "@/lib/supabase";
import type { PlatformJobRow, PostRow, PublishResult } from "@/lib/types";
import {
  publishFacebookPhotoOrMulti,
  publishFacebookReel,
  publishInstagramImageOrCarousel,
  publishInstagramReel,
} from "./meta";
import { publishLinkedInVideo } from "./linkedin";
import { publishTikTokPhoto, publishTikTokVideo } from "./tiktok";
import { publishThreadsPost } from "./threads";
import { publishPortfolioArticle, syncPortfolioSocialLinksIfPublished } from "./portfolio";

const TERMINAL_SUCCESS_STATUSES = new Set(["published", "scheduled_native", "sent_to_draft"]);

export class CronTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CronTimeoutError";
  }
}

export async function cleanupR2IfPostComplete(postId: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  const { data: post } = await sb.from("posts").select("*").eq("id", postId).single();
  if (!post || post.r2_deleted_at) return false;

  const mediaKeys = Array.isArray((post as PostRow).media_items)
    ? (post as PostRow).media_items!.map((m) => m.r2Key).filter(Boolean)
    : [];
  const allKeys = [post.r2_key, ...mediaKeys].filter(Boolean);
  if (allKeys.length === 0) return false;

  const { data: jobs } = await sb.from("platform_jobs").select("status").eq("post_id", postId);
  if (!jobs || jobs.length === 0) return false;

  const allDone = jobs.every((j) => TERMINAL_SUCCESS_STATUSES.has(j.status));
  if (!allDone) return false;

  try {
    await deleteR2Objects(allKeys);
    await sb
      .from("posts")
      .update({ r2_deleted_at: new Date().toISOString() })
      .eq("id", postId);
    return true;
  } catch (err) {
    console.error(`[R2 cleanup] gagal hapus ${allKeys.join(", ")}:`, err);
    return false;
  }
}

export async function executePlatformJob(
  jobId: string,
  options?: {
    allowResyncPublished?: boolean;
    timeoutMs?: number;
    requeueOnTimeout?: boolean;
  }
): Promise<{
  ok: boolean;
  jobId: string;
  status: string;
  error?: string;
}> {
  const sb = getSupabaseAdmin();

  // 1. Atomic lock agar cron tidak double-publish
  const staleLockBefore = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const lockFilter = options?.allowResyncPublished
    ? `status.eq.queued,status.eq.failed,status.eq.published,and(status.eq.processing,locked_at.lt.${staleLockBefore})`
    : `status.eq.queued,status.eq.failed,and(status.eq.processing,locked_at.lt.${staleLockBefore})`;

  const { data: lockedJob, error: lockErr } = await sb
    .from("platform_jobs")
    .update({
      status: "processing",
      locked_at: new Date().toISOString(),
      error_message: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .or(lockFilter)
    .select("*")
    .maybeSingle();

  if (lockErr || !lockedJob) {
    return { ok: false, jobId, status: "skipped", error: lockErr?.message || "Job sedang diproses atau sudah selesai." };
  }

  const job = lockedJob as PlatformJobRow;

  const { data: postData, error: postErr } = await sb
    .from("posts")
    .select("*")
    .eq("id", job.post_id)
    .single();

  if (postErr || !postData) {
    await sb
      .from("platform_jobs")
      .update({ status: "failed", error_message: "Data video induk tidak ditemukan.", locked_at: null })
      .eq("id", jobId);
    return { ok: false, jobId, status: "failed", error: "Data video induk tidak ditemukan." };
  }

  const post = postData as PostRow;
  const settings = await getAppSettings();
  const caption = (job.custom_caption?.trim() ? job.custom_caption : post.global_caption) || "";
  const title = (job.custom_title?.trim() ? job.custom_title : caption.split("\n")[0] || post.file_name).trim();

  const input = { post, job, settings, caption, title };

  try {
    const isImagePost = post.post_type === "image";
    const runPublisher = async (): Promise<PublishResult> => {
      switch (job.platform) {
        case "instagram":
          return isImagePost
            ? await publishInstagramImageOrCarousel(input)
            : await publishInstagramReel(input);
        case "instagram_trial":
          if (isImagePost) {
            throw new Error("Instagram Trial Reels hanya mendukung konten video Reels.");
          }
          return await publishInstagramReel(input);
        case "facebook":
          return isImagePost
            ? await publishFacebookPhotoOrMulti(input)
            : await publishFacebookReel(input);
        case "linkedin":
          return await publishLinkedInVideo(input);
        case "tiktok":
          return isImagePost
            ? await publishTikTokPhoto(input)
            : await publishTikTokVideo(input);
        case "threads":
          return await publishThreadsPost(input);
        case "portfolio_article":
          return await publishPortfolioArticle(input);
        default:
          throw new Error(`Platform tidak dikenal: ${job.platform}`);
      }
    };

    let result: PublishResult;
    if (options?.timeoutMs && options.timeoutMs > 0) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        result = await Promise.race([
          runPublisher(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              reject(
                new CronTimeoutError(
                  `Job ${job.platform} melewati batas waktu cron (${Math.round(
                    options.timeoutMs! / 1000
                  )}d). Dijadwalkan ulang otomatis.`
                )
              );
            }, options.timeoutMs);
          }),
        ]);
      } finally {
        if (timer) clearTimeout(timer);
      }
    } else {
      result = await runPublisher();
    }

    await sb
      .from("platform_jobs")
      .update({
        status: result.status,
        external_id: result.externalId ?? null,
        external_url: result.externalUrl ?? null,
        error_message: null,
        locked_at: null,
        published_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    // Non-blocking sync: jika sosmed baru saja terbit & artikel portfolio sudah live, lengkapi social_links
    if (job.platform !== "portfolio_article" && result.externalUrl) {
      await syncPortfolioSocialLinksIfPublished(post.id);
    }

    await cleanupR2IfPostComplete(post.id);

    return { ok: true, jobId, status: result.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isTemporary =
      err instanceof CronTimeoutError ||
      message.toLowerCase().includes("masih memproses");
    const shouldRequeue = Boolean(options?.requeueOnTimeout && isTemporary);

    await sb
      .from("platform_jobs")
      .update({
        status: shouldRequeue ? "queued" : "failed",
        error_message: message,
        locked_at: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    return { ok: false, jobId, status: shouldRequeue ? "queued" : "failed", error: message };
  }
}
