import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import type { ArticleDraft, IgTrialStrategy, MediaItem, Platform, PostType } from "@/lib/types";
import { ALL_PLATFORMS } from "@/lib/types";

/** Hapus lone surrogate UTF-16 agar tidak pernah menyebabkan "Empty or invalid json" di Supabase */
function safeUnicode(input: string | undefined | null): string {
  if (!input) return "";
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = input as any;
  if (typeof s.toWellFormed === "function") {
    return s.toWellFormed();
  }
  return input.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function safeSlice(input: string, maxChars: number): string {
  return Array.from(safeUnicode(input)).slice(0, maxChars).join("");
}

interface BatchPostInput {
  postType?: PostType;
  fileName: string;
  r2Key?: string;
  videoUrl?: string;
  mediaItems?: MediaItem[];
  fileSizeBytes?: number;
  durationSeconds?: number;
  globalCaption: string;
  scheduledAt: string;
  platforms: Platform[];
  articleDraft?: ArticleDraft | null;
  autoReply?: {
    enabled?: boolean;
    keywords?: string;
    replyCommentText?: string;
    dmText?: string;
  };
  overrides?: Partial<
    Record<
      Platform,
      {
        customTitle?: string;
        customCaption?: string;
        igCollabUsername?: string;
        igTrialStrategy?: IgTrialStrategy | null;
      }
    >
  >;
}

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("posts")
      .select("*, platform_jobs(*)")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ posts: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat daftar post.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { items?: BatchPostInput[] };
    const items = body.items ?? [];
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "Minimal 1 video diperlukan." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const createdPostIds: string[] = [];

    for (const item of items) {
      const postType: PostType =
        item.postType === "text" ? "text" : item.postType === "image" ? "image" : "video";
      const validPlatforms = (item.platforms ?? []).filter((p) => ALL_PLATFORMS.includes(p));
      const cleanMediaItems: MediaItem[] = (item.mediaItems ?? [])
        .filter((m) => m && m.r2Key && m.url)
        .map((m) => ({
          r2Key: m.r2Key,
          url: m.url,
          fileName: safeUnicode(m.fileName || "image.jpg"),
          fileSizeBytes: m.fileSizeBytes,
        }));

      if (
        !item.scheduledAt ||
        validPlatforms.length === 0 ||
        (postType === "video" && (!item.r2Key || !item.videoUrl)) ||
        (postType === "text" && !item.globalCaption?.trim()) ||
        (postType === "image" && cleanMediaItems.length === 0)
      ) {
        return NextResponse.json(
          { error: `Data tidak lengkap untuk "${item.fileName || "postingan"}".` },
          { status: 400 }
        );
      }

      const autoReplyEnabled = Boolean(item.autoReply?.enabled) && validPlatforms.includes("instagram");
      const autoReplyComment = safeUnicode(item.autoReply?.replyCommentText).trim();
      const autoReplyDm = safeUnicode(item.autoReply?.dmText).trim();
      if (autoReplyEnabled && !autoReplyComment && !autoReplyDm) {
        return NextResponse.json(
          {
            error: `Auto-Reply Komentar IG aktif pada "${item.fileName || "postingan"}", isi minimal Balasan Komentar atau Pesan DM.`,
          },
          { status: 400 }
        );
      }

      const cleanCaption = safeUnicode(item.globalCaption ?? "");
      const cleanFileName = safeUnicode(item.fileName);
      const firstMedia = cleanMediaItems[0];

      const { data: post, error: postErr } = await sb
        .from("posts")
        .insert({
          post_type: postType,
          file_name:
            cleanFileName ||
            (postType === "text"
              ? safeSlice(cleanCaption.trim(), 48) || "Text Post"
              : postType === "image"
              ? safeSlice(cleanCaption.trim(), 48) || firstMedia?.fileName || "Image Post"
              : "video.mp4"),
          r2_key: postType === "image" ? firstMedia?.r2Key ?? "" : item.r2Key ?? "",
          video_url: postType === "image" ? firstMedia?.url ?? "" : item.videoUrl ?? "",
          media_items: postType === "image" ? cleanMediaItems : [],
          file_size_bytes: item.fileSizeBytes ?? null,
          duration_seconds: item.durationSeconds ?? null,
          global_caption: cleanCaption,
          scheduled_at: new Date(item.scheduledAt).toISOString(),
          article_draft: item.articleDraft ?? null,
        })
        .select("id")
        .single();

      if (postErr || !post) {
        return NextResponse.json(
          { error: `Gagal menyimpan post: ${postErr?.message || "unknown"}` },
          { status: 500 }
        );
      }

      const jobsToInsert = validPlatforms.map((platform) => {
        const ov = item.overrides?.[platform];
        const rawTrial = ov?.igTrialStrategy;
        const igTrialStrategy: IgTrialStrategy | null =
          postType === "video" && platform === "instagram_trial"
            ? rawTrial === "MANUAL"
              ? "MANUAL"
              : "SS_PERFORMANCE"
            : postType === "video" &&
              platform === "instagram" &&
              (rawTrial === "MANUAL" || rawTrial === "SS_PERFORMANCE")
            ? rawTrial
            : null;
        return {
          post_id: post.id,
          platform,
          status: "queued",
          custom_title: safeUnicode(ov?.customTitle).trim() || null,
          custom_caption: safeUnicode(ov?.customCaption).trim() || null,
          ig_collab_username:
            platform === "instagram" && !igTrialStrategy ? ov?.igCollabUsername?.trim() || null : null,
          ig_trial_strategy: igTrialStrategy,
          scheduled_at: new Date(item.scheduledAt).toISOString(),
        };
      });

      const { error: jobsErr } = await sb.from("platform_jobs").insert(jobsToInsert);
      if (jobsErr) {
        return NextResponse.json(
          { error: `Gagal membuat antrean platform: ${jobsErr.message}` },
          { status: 500 }
        );
      }

      if (autoReplyEnabled) {
        const keywords = safeUnicode(item.autoReply?.keywords)
          .split(",")
          .map((k) => k.trim().toLowerCase())
          .filter(Boolean);
        const ruleName = `Auto-Reply: ${safeSlice(cleanFileName || firstMedia?.fileName || "Carousel", 60)}`;
        const baseRule = {
          name: ruleName,
          platform: "instagram" as const,
          trigger_type: "comment" as const,
          keywords,
          reply_comment_text: autoReplyComment,
          dm_text: autoReplyDm,
          is_active: true,
        };
        const { error: ruleErr } = await sb
          .from("automation_rules")
          .insert({ ...baseRule, post_id: post.id });
        if (ruleErr && ruleErr.message.includes("post_id")) {
          await sb.from("automation_rules").insert(baseRule);
        } else if (ruleErr) {
          return NextResponse.json(
            { error: `Post tersimpan, tapi gagal membuat aturan Auto-Reply: ${ruleErr.message}` },
            { status: 500 }
          );
        }
      }

      createdPostIds.push(post.id);
    }

    return NextResponse.json({ ok: true, count: createdPostIds.length, postIds: createdPostIds });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menjadwalkan batch video.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
