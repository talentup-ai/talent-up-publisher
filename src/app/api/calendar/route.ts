import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { decryptSecret } from "@/lib/crypto";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import type { PostWithJobs } from "@/lib/types";

export interface ExternalCalendarItem {
  id: string;
  source: "facebook_scheduled" | "instagram_published" | "threads_published";
  title: string;
  scheduledAt: string;
  url?: string;
}

async function fetchExternalSocialItems(knownExternalIds: Set<string>): Promise<ExternalCalendarItem[]> {
  const items: ExternalCalendarItem[] = [];

  // 1. Meta: Facebook Page Scheduled Posts + Instagram Recent Published Media
  try {
    const meta = await getDecryptedOAuthToken("meta");
    if (meta) {
      const fbPageId = String(meta.metadata.fb_page_id || "");
      const fbPageTokenEnc = String(meta.metadata.fb_page_token_enc || "");
      const fbPageToken = fbPageTokenEnc ? decryptSecret(fbPageTokenEnc) : meta.accessToken;
      const igUserId = String(meta.metadata.ig_user_id || "");

      const tasks: Promise<void>[] = [];

      if (fbPageId && fbPageToken) {
        tasks.push(
          fetch(
            `https://graph.facebook.com/v22.0/${fbPageId}/scheduled_posts?fields=id,message,scheduled_publish_time,permalink_url&limit=25&access_token=${encodeURIComponent(
              fbPageToken
            )}`,
            { signal: AbortSignal.timeout(6000) }
          )
            .then((r) => (r.ok ? r.json() : null))
            .then(
              (
                data: {
                  data?: Array<{
                    id: string;
                    message?: string;
                    scheduled_publish_time?: number;
                    permalink_url?: string;
                  }>;
                } | null
              ) => {
                for (const p of data?.data ?? []) {
                  if (!p.scheduled_publish_time || knownExternalIds.has(p.id)) continue;
                  items.push({
                    id: `fb_sched_${p.id}`,
                    source: "facebook_scheduled",
                    title: (p.message || "Facebook Scheduled Post").slice(0, 80),
                    scheduledAt: new Date(p.scheduled_publish_time * 1000).toISOString(),
                    url: p.permalink_url,
                  });
                }
              }
            )
            .catch(() => {})
        );
      }

      if (igUserId) {
        tasks.push(
          fetch(
            `https://graph.facebook.com/v22.0/${igUserId}/media?fields=id,caption,permalink,timestamp&limit=15&access_token=${encodeURIComponent(
              meta.accessToken
            )}`,
            { signal: AbortSignal.timeout(6000) }
          )
            .then((r) => (r.ok ? r.json() : null))
            .then(
              (
                data: {
                  data?: Array<{
                    id: string;
                    caption?: string;
                    permalink?: string;
                    timestamp?: string;
                  }>;
                } | null
              ) => {
                for (const m of data?.data ?? []) {
                  if (!m.timestamp || knownExternalIds.has(m.id)) continue;
                  items.push({
                    id: `ig_pub_${m.id}`,
                    source: "instagram_published",
                    title: (m.caption || "Instagram Post").slice(0, 80),
                    scheduledAt: new Date(m.timestamp).toISOString(),
                    url: m.permalink,
                  });
                }
              }
            )
            .catch(() => {})
        );
      }

      await Promise.all(tasks);
    }
  } catch {
    // Non-blocking external sync
  }

  // 2. Threads: Recent Published Posts
  try {
    const threads = await getDecryptedOAuthToken("threads");
    const threadsUserId = String(threads?.metadata.threads_user_id || "");
    if (threads && threadsUserId) {
      const res = await fetch(
        `https://graph.threads.net/v1.0/${threadsUserId}/threads?fields=id,text,permalink,timestamp&limit=15&access_token=${encodeURIComponent(
          threads.accessToken
        )}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          data?: Array<{ id: string; text?: string; permalink?: string; timestamp?: string }>;
        };
        for (const t of data.data ?? []) {
          if (!t.timestamp || knownExternalIds.has(t.id)) continue;
          items.push({
            id: `th_pub_${t.id}`,
            source: "threads_published",
            title: (t.text || "Threads Post").slice(0, 80),
            scheduledAt: new Date(t.timestamp).toISOString(),
            url: t.permalink,
          });
        }
      }
    }
  } catch {
    // Non-blocking external sync
  }

  return items;
}

export async function GET(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("posts")
      .select("*, platform_jobs(*)")
      .order("scheduled_at", { ascending: true })
      .limit(200);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const posts = (data ?? []) as PostWithJobs[];
    const url = new URL(request.url);
    const includeExternal = url.searchParams.get("sync") !== "0";

    const knownExternalIds = new Set<string>();
    for (const p of posts) {
      for (const j of p.platform_jobs) {
        if (j.external_id) knownExternalIds.add(j.external_id);
      }
    }

    const externalItems = includeExternal ? await fetchExternalSocialItems(knownExternalIds) : [];

    return NextResponse.json({ posts, externalItems });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat kalender.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
