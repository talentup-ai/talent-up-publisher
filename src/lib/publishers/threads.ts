import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import { splitIntoThreadChunks } from "@/lib/threads-utils";
import type { OAuthProvider, PublishInput, PublishResult } from "@/lib/types";

const THREADS_BASE = "https://graph.threads.net/v1.0";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createThreadsContainer(params: {
  userId: string;
  accessToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO" | "CAROUSEL";
  text?: string;
  mediaUrl?: string;
  childrenIds?: string[];
  isCarouselItem?: boolean;
  replyToId?: string;
  topicTag?: string;
}): Promise<string> {
  const form = new URLSearchParams({
    media_type: params.mediaType,
    access_token: params.accessToken,
  });

  if (params.text) {
    form.set("text", params.text);
  }
  if (params.topicTag && !params.replyToId) {
    const cleanTag = params.topicTag.replace(/[.&]/g, "").trim().slice(0, 50);
    if (cleanTag) {
      form.set("topic_tag", cleanTag);
    }
  }
  if (params.mediaType === "VIDEO" && params.mediaUrl) {
    form.set("video_url", params.mediaUrl);
  } else if (params.mediaType === "IMAGE" && params.mediaUrl) {
    form.set("image_url", params.mediaUrl);
  } else if (params.mediaType === "CAROUSEL" && params.childrenIds?.length) {
    form.set("children", params.childrenIds.join(","));
  }
  if (params.isCarouselItem) {
    form.set("is_carousel_item", "true");
  }
  if (params.replyToId) {
    form.set("reply_to_id", params.replyToId);
  }

  const createRes = await fetch(`${THREADS_BASE}/${params.userId}/threads`, {
    method: "POST",
    body: form,
  });
  const createData = (await createRes.json()) as { id?: string; error?: { message?: string } };
  if (!createRes.ok || !createData.id) {
    throw new Error(
      `Threads create container (${params.mediaType}) gagal: ${
        createData.error?.message || createRes.statusText
      }`
    );
  }

  const creationId = createData.id;

  if (params.mediaType === "VIDEO" || params.mediaType === "IMAGE" || params.mediaType === "CAROUSEL") {
    const maxAttempts = params.mediaType === "VIDEO" ? 16 : 6;
    const delayMs = params.mediaType === "VIDEO" ? 2500 : 1200;
    let ready = false;
    for (let i = 0; i < maxAttempts; i++) {
      await sleep(delayMs);
      const statusRes = await fetch(
        `${THREADS_BASE}/${creationId}?fields=status,error_message&access_token=${encodeURIComponent(
          params.accessToken
        )}`
      );
      const statusData = (await statusRes.json()) as {
        status?: string;
        error_message?: string;
      };
      if (statusData.status === "FINISHED") {
        ready = true;
        break;
      }
      if (statusData.status === "ERROR" || statusData.status === "EXPIRED") {
        throw new Error(
          `Threads processing gagal: ${statusData.error_message || statusData.status}`
        );
      }
    }
    if (!ready) {
      throw new Error("Threads masih memproses media (timeout). Coba klik Retry.");
    }
  } else {
    // Tunggu sebentar + cek status container TEXT karena Meta kadang butuh 2-5 detik propagasi sebelum threads_publish
    for (let i = 0; i < 4; i++) {
      await sleep(i === 0 ? 1500 : 1200);
      try {
        const statusRes = await fetch(
          `${THREADS_BASE}/${creationId}?fields=status,error_message&access_token=${encodeURIComponent(
            params.accessToken
          )}`
        );
        if (!statusRes.ok) continue;
        const statusData = (await statusRes.json().catch(() => ({}))) as {
          status?: string;
          error_message?: string;
        };
        if (statusData.status === "FINISHED") break;
        if (statusData.status === "ERROR" || statusData.status === "EXPIRED") {
          throw new Error(
            `Threads processing gagal: ${statusData.error_message || statusData.status}`
          );
        }
      } catch (err) {
        if (err instanceof Error && err.message.startsWith("Threads processing gagal:")) {
          throw err;
        }
        // Abaikan error cek status sementara; biarkan retry di threads_publish menangani propagasi
      }
    }
  }

  return creationId;
}

async function publishThreadsContainer(
  userId: string,
  accessToken: string,
  creationId: string
): Promise<string> {
  let lastError = "Threads publish gagal.";
  const delays = [2000, 3000, 4500];
  for (let attempt = 0; attempt < 4; attempt++) {
    const pubRes = await fetch(`${THREADS_BASE}/${userId}/threads_publish`, {
      method: "POST",
      body: new URLSearchParams({
        creation_id: creationId,
        access_token: accessToken,
      }),
    });
    const pubData = (await pubRes.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (pubRes.ok && pubData.id) {
      return pubData.id;
    }
    const msg = pubData.error?.message || pubRes.statusText;
    const low = msg.toLowerCase();
    lastError = `Threads publish gagal: ${msg}`;
    const isTransient =
      low.includes("unknown error") ||
      low.includes("does not exist") ||
      low.includes("not ready") ||
      low.includes("still processing") ||
      low.includes("temporarily unavailable");
    if (attempt < delays.length && isTransient) {
      await sleep(delays[attempt]);
      continue;
    }
    throw new Error(lastError);
  }
  throw new Error(lastError);
}

async function createAndPublishContainer(params: {
  userId: string;
  accessToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO";
  text: string;
  mediaUrl?: string;
  replyToId?: string;
  topicTag?: string;
}): Promise<string> {
  const creationId = await createThreadsContainer(params);
  return publishThreadsContainer(params.userId, params.accessToken, creationId);
}

export interface ThreadsPostInsights {
  views: number;
  likes: number;
  replies: number;
  reposts: number;
  quotes: number;
}

export interface ThreadsUserPostItem {
  id: string;
  text: string;
  timestamp: string;
  permalink?: string;
  mediaType?: string;
}

export async function fetchThreadsUserPosts(
  provider: OAuthProvider = "threads_catatancompany",
  limit = 25
): Promise<ThreadsUserPostItem[]> {
  const token = await getDecryptedOAuthToken(provider);
  if (!token) {
    throw new Error(`Akun ${provider} belum terhubung.`);
  }
  const threadsUserId = String(token.metadata.threads_user_id || "");
  if (!threadsUserId) {
    throw new Error(`Threads User ID tidak ditemukan untuk ${provider}.`);
  }

  const safeLimit = Math.max(1, Math.min(50, limit));
  const url = `${THREADS_BASE}/${encodeURIComponent(
    threadsUserId
  )}/threads?fields=id,text,timestamp,permalink,media_type&limit=${safeLimit}&access_token=${encodeURIComponent(
    token.accessToken
  )}`;

  const res = await fetch(url);
  const data = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      id?: string;
      text?: string;
      timestamp?: string;
      permalink?: string;
      media_type?: string;
    }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      `Gagal ambil daftar post Threads (${provider}): ${data.error?.message || res.statusText}`
    );
  }

  return (data.data ?? [])
    .filter((p) => Boolean(p.id))
    .map((p) => ({
      id: String(p.id),
      text: String(p.text ?? ""),
      timestamp: String(p.timestamp ?? new Date().toISOString()),
      permalink: p.permalink ? String(p.permalink) : undefined,
      mediaType: p.media_type ? String(p.media_type) : undefined,
    }));
}

export async function fetchThreadsFollowersCount(
  provider: OAuthProvider = "threads_catatancompany"
): Promise<number | null> {
  try {
    const token = await getDecryptedOAuthToken(provider);
    if (!token) return null;
    const threadsUserId = String(token.metadata.threads_user_id || "");
    if (!threadsUserId) return null;

    const url = `${THREADS_BASE}/${encodeURIComponent(
      threadsUserId
    )}/threads_insights?metric=followers_count&access_token=${encodeURIComponent(
      token.accessToken
    )}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ name?: string; total_value?: { value?: number }; values?: Array<{ value?: number }> }>;
    };
    if (!res.ok) return null;
    const item = (data.data ?? []).find((d) => d.name === "followers_count");
    if (!item) return null;
    return Number(item.total_value?.value ?? item.values?.[0]?.value ?? 0) || 0;
  } catch {
    return null;
  }
}

export interface ThreadsPublishingLimit {
  quotaUsage: number;
  quotaTotal: number;
}

export async function fetchThreadsPublishingLimit(
  provider: OAuthProvider = "threads_catatancompany"
): Promise<ThreadsPublishingLimit | null> {
  try {
    const token = await getDecryptedOAuthToken(provider);
    if (!token) return null;
    const threadsUserId = String(token.metadata.threads_user_id || "");
    if (!threadsUserId) return null;

    const url = `${THREADS_BASE}/${encodeURIComponent(
      threadsUserId
    )}/threads_publishing_limit?fields=quota_usage,config&access_token=${encodeURIComponent(
      token.accessToken
    )}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{ quota_usage?: number; config?: { quota_total?: number } }>;
    };
    if (!res.ok || !data.data?.[0]) return null;
    const row = data.data[0];
    return {
      quotaUsage: Number(row.quota_usage ?? 0) || 0,
      quotaTotal: Number(row.config?.quota_total ?? 250) || 250,
    };
  } catch {
    return null;
  }
}

export interface ThreadsCommentItem {
  id: string;
  text: string;
  username: string;
  timestamp: string;
  isOwnedByMe: boolean;
  isReply?: boolean;
  repliedToId?: string;
}

export class ThreadsReplyApiError extends Error {
  code?: number;
  isPermissionError: boolean;
  constructor(message: string, code?: number) {
    super(message);
    this.name = "ThreadsReplyApiError";
    this.code = code;
    this.isPermissionError =
      code === 10 ||
      code === 200 ||
      code === 190 ||
      /permission|threads_read_replies|not authorized|oauth|access token/i.test(message);
  }
}

export async function fetchThreadsConversation(
  threadId: string,
  provider: OAuthProvider = "threads_catatancompany",
  options?: { strict?: boolean; limit?: number }
): Promise<ThreadsCommentItem[]> {
  try {
    const token = await getDecryptedOAuthToken(provider);
    if (!token) {
      if (options?.strict) {
        throw new ThreadsReplyApiError(`Akun ${provider} belum terhubung.`);
      }
      return [];
    }
    const ownUsername = String(token.metadata.threads_username || "").toLowerCase();
    const safeLimit = Math.max(1, Math.min(100, options?.limit ?? 50));

    const url = `${THREADS_BASE}/${encodeURIComponent(
      threadId
    )}/conversation?fields=id,text,username,timestamp,is_reply,is_reply_owned_by_me,replied_to&limit=${safeLimit}&access_token=${encodeURIComponent(
      token.accessToken
    )}`;
    const res = await fetch(url);
    const data = (await res.json().catch(() => ({}))) as {
      data?: Array<{
        id?: string;
        text?: string;
        username?: string;
        timestamp?: string;
        is_reply?: boolean;
        is_reply_owned_by_me?: boolean;
        replied_to?: { id?: string } | string;
      }>;
      error?: { message?: string; code?: number };
    };
    if (!res.ok) {
      const errMsg = data.error?.message || res.statusText || `HTTP ${res.status}`;
      const errCode = data.error?.code;
      const wrapped = new ThreadsReplyApiError(
        `Gagal baca komentar Threads (${threadId}): ${errMsg}${errCode ? ` [code ${errCode}]` : ""}`,
        errCode
      );
      console.error("[threads]", wrapped.message);
      if (options?.strict) throw wrapped;
      return [];
    }

    return (data.data ?? [])
      .filter((r) => Boolean(r.id) && Boolean(r.text?.trim()))
      .map((r) => {
        const uname = String(r.username || "");
        const repliedToId =
          typeof r.replied_to === "string"
            ? r.replied_to
            : r.replied_to?.id
            ? String(r.replied_to.id)
            : undefined;
        return {
          id: String(r.id),
          text: String(r.text || ""),
          username: uname,
          timestamp: String(r.timestamp || ""),
          isOwnedByMe:
            Boolean(r.is_reply_owned_by_me) ||
            (Boolean(ownUsername) && uname.toLowerCase() === ownUsername),
          isReply: r.is_reply,
          repliedToId,
        };
      });
  } catch (err) {
    if (err instanceof ThreadsReplyApiError) {
      if (options?.strict) throw err;
      return [];
    }
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[threads] fetchThreadsConversation(${threadId}) error:`, msg);
    if (options?.strict) {
      throw new ThreadsReplyApiError(`Gagal baca komentar Threads (${threadId}): ${msg}`);
    }
    return [];
  }
}

export async function fetchThreadsReplies(
  threadId: string,
  provider: OAuthProvider = "threads_catatancompany"
): Promise<ThreadsCommentItem[]> {
  return fetchThreadsConversation(threadId, provider, { strict: false });
}

export async function replyToThreadsComment(
  replyToId: string,
  text: string,
  provider: OAuthProvider = "threads_catatancompany"
): Promise<string> {
  const token = await getDecryptedOAuthToken(provider);
  if (!token) throw new Error(`Akun ${provider} belum terhubung.`);
  const threadsUserId = String(token.metadata.threads_user_id || "");
  if (!threadsUserId) throw new Error(`Threads User ID tidak ditemukan untuk ${provider}.`);

  return createAndPublishContainer({
    userId: threadsUserId,
    accessToken: token.accessToken,
    mediaType: "TEXT",
    text: text.trim().slice(0, 480),
    replyToId,
  });
}

export async function fetchThreadsPostInsights(
  threadId: string,
  provider: OAuthProvider = "threads_catatancompany"
): Promise<ThreadsPostInsights> {
  const token = await getDecryptedOAuthToken(provider);
  if (!token) {
    throw new Error(`Akun ${provider} belum terhubung.`);
  }

  const metrics = "views,likes,replies,reposts,quotes";
  const url = `${THREADS_BASE}/${encodeURIComponent(
    threadId
  )}/insights?metric=${metrics}&access_token=${encodeURIComponent(token.accessToken)}`;

  const res = await fetch(url);
  const data = (await res.json().catch(() => ({}))) as {
    data?: Array<{
      name?: string;
      values?: Array<{ value?: number }>;
      total_value?: { value?: number };
    }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(
      `Gagal ambil insights Threads (${threadId}): ${data.error?.message || res.statusText}`
    );
  }

  const out: ThreadsPostInsights = {
    views: 0,
    likes: 0,
    replies: 0,
    reposts: 0,
    quotes: 0,
  };

  for (const item of data.data ?? []) {
    const val = Number(item.values?.[0]?.value ?? item.total_value?.value ?? 0) || 0;
    if (item.name === "views") out.views = val;
    else if (item.name === "likes") out.likes = val;
    else if (item.name === "replies") out.replies = val;
    else if (item.name === "reposts") out.reposts = val;
    else if (item.name === "quotes") out.quotes = val;
  }

  return out;
}

export async function publishThreadsChain(
  messages: string[],
  provider: OAuthProvider = "threads",
  options?: { topicTag?: string }
): Promise<{ rootId: string; permalink?: string }> {
  const cleanMessages = messages.map((m) => m.trim()).filter(Boolean);
  if (cleanMessages.length === 0) {
    throw new Error("Minimal 1 teks utas diperlukan untuk Threads.");
  }

  const token = await getDecryptedOAuthToken(provider);
  if (!token) {
    throw new Error(`Akun Threads (${provider}) belum terhubung. Hubungkan di halaman Settings.`);
  }

  const threadsUserId = String(token.metadata.threads_user_id || "");
  if (!threadsUserId) {
    throw new Error("Threads User ID tidak ditemukan. Hubungkan ulang Threads di Settings.");
  }

  const rootId = await createAndPublishContainer({
    userId: threadsUserId,
    accessToken: token.accessToken,
    mediaType: "TEXT",
    text: cleanMessages[0],
    topicTag: options?.topicTag,
  });

  let lastPublishedId = rootId;
  for (let i = 1; i < cleanMessages.length; i++) {
    await sleep(2000);
    lastPublishedId = await createAndPublishContainer({
      userId: threadsUserId,
      accessToken: token.accessToken,
      mediaType: "TEXT",
      text: cleanMessages[i],
      replyToId: lastPublishedId,
    });
  }

  let permalink: string | undefined;
  try {
    const permRes = await fetch(
      `${THREADS_BASE}/${rootId}?fields=permalink&access_token=${encodeURIComponent(
        token.accessToken
      )}`
    );
    const permData = (await permRes.json()) as { permalink?: string };
    if (permData.permalink) permalink = permData.permalink;
  } catch {
    // Optional
  }

  return { rootId, permalink };
}

export async function publishThreadsPost(input: PublishInput): Promise<PublishResult> {
  const token = await getDecryptedOAuthToken("threads");
  if (!token) {
    throw new Error("Akun Threads belum terhubung. Hubungkan di halaman Settings.");
  }

  const threadsUserId = String(token.metadata.threads_user_id || "");
  if (!threadsUserId) {
    throw new Error("Threads User ID tidak ditemukan. Hubungkan ulang Threads di Settings.");
  }

  const isTextPost = input.post.post_type === "text";
  const isImagePost = input.post.post_type === "image";
  const imageItems = (input.post.media_items ?? []).map((m) => m.url).filter(Boolean);
  const effectiveImageUrls =
    imageItems.length > 0
      ? imageItems
      : input.post.video_url?.trim()
      ? [input.post.video_url.trim()]
      : [];

  // Pecah otomatis tulisan panjang (>490 karakter) menjadi beberapa utas bersambung
  const chunks = splitIntoThreadChunks(input.caption, 490);

  let rootId: string;
  if (isImagePost) {
    if (effectiveImageUrls.length === 0) {
      throw new Error("Minimal 1 gambar diperlukan untuk Threads.");
    }
    if (effectiveImageUrls.length === 1) {
      rootId = await createAndPublishContainer({
        userId: threadsUserId,
        accessToken: token.accessToken,
        mediaType: "IMAGE",
        text: chunks[0],
        mediaUrl: effectiveImageUrls[0],
      });
    } else {
      const childIds: string[] = [];
      for (const url of effectiveImageUrls.slice(0, 20)) {
        const childId = await createThreadsContainer({
          userId: threadsUserId,
          accessToken: token.accessToken,
          mediaType: "IMAGE",
          mediaUrl: url,
          isCarouselItem: true,
        });
        childIds.push(childId);
      }
      const carouselId = await createThreadsContainer({
        userId: threadsUserId,
        accessToken: token.accessToken,
        mediaType: "CAROUSEL",
        text: chunks[0],
        childrenIds: childIds,
      });
      rootId = await publishThreadsContainer(threadsUserId, token.accessToken, carouselId);
    }
  } else {
    const hasMedia = Boolean(input.post.video_url?.trim());
    const firstMediaType: "TEXT" | "IMAGE" | "VIDEO" = !hasMedia
      ? "TEXT"
      : isTextPost
      ? "IMAGE"
      : "VIDEO";

    if (firstMediaType === "TEXT" && !chunks[0]) {
      throw new Error("Teks untuk Threads tidak boleh kosong.");
    }

    if (firstMediaType === "VIDEO") {
      const sb = getSupabaseAdmin();
      let creationId = input.job.external_id?.trim() || "";
      let alreadyReady = false;

      if (creationId) {
        try {
          const checkRes = await fetch(
            `${THREADS_BASE}/${creationId}?fields=status,error_message&access_token=${encodeURIComponent(
              token.accessToken
            )}`
          );
          const checkData = (await checkRes.json()) as { status?: string };
          if (!checkRes.ok || checkData.status === "ERROR" || checkData.status === "EXPIRED") {
            creationId = "";
          } else if (checkData.status === "FINISHED") {
            alreadyReady = true;
          }
        } catch {
          creationId = "";
        }
      }

      if (!creationId) {
        const form = new URLSearchParams({
          media_type: "VIDEO",
          video_url: input.post.video_url,
          access_token: token.accessToken,
        });
        if (chunks[0]) form.set("text", chunks[0]);

        const createRes = await fetch(`${THREADS_BASE}/${threadsUserId}/threads`, {
          method: "POST",
          body: form,
        });
        const createData = (await createRes.json()) as {
          id?: string;
          error?: { message?: string };
        };
        if (!createRes.ok || !createData.id) {
          throw new Error(
            `Threads create container (VIDEO) gagal: ${
              createData.error?.message || createRes.statusText
            }`
          );
        }
        creationId = createData.id;
        await sb.from("platform_jobs").update({ external_id: creationId }).eq("id", input.job.id);
      }

      if (!alreadyReady) {
        let ready = false;
        for (let i = 0; i < 8; i++) {
          await sleep(2500);
          const statusRes = await fetch(
            `${THREADS_BASE}/${creationId}?fields=status,error_message&access_token=${encodeURIComponent(
              token.accessToken
            )}`
          );
          const statusData = (await statusRes.json()) as {
            status?: string;
            error_message?: string;
          };
          if (statusData.status === "FINISHED") {
            ready = true;
            break;
          }
          if (statusData.status === "ERROR" || statusData.status === "EXPIRED") {
            await sb.from("platform_jobs").update({ external_id: null }).eq("id", input.job.id);
            throw new Error(
              `Threads processing gagal: ${statusData.error_message || statusData.status}`
            );
          }
        }
        if (!ready) {
          throw new Error("Threads masih memproses media (timeout). Coba klik Retry.");
        }
      }

      try {
        rootId = await publishThreadsContainer(threadsUserId, token.accessToken, creationId);
      } catch (pubErr) {
        const pubMsg = pubErr instanceof Error ? pubErr.message : String(pubErr);
        if (
          pubMsg.toLowerCase().includes("does not exist") ||
          pubMsg.toLowerCase().includes("expired") ||
          pubMsg.toLowerCase().includes("unknown error")
        ) {
          await sb.from("platform_jobs").update({ external_id: null }).eq("id", input.job.id);
        }
        throw pubErr;
      }
    } else {
      // Publish utas pertama (root post — TEXT atau IMAGE)
      rootId = await createAndPublishContainer({
        userId: threadsUserId,
        accessToken: token.accessToken,
        mediaType: firstMediaType,
        text: chunks[0],
        mediaUrl: hasMedia ? input.post.video_url : undefined,
      });
    }
  }

  // Jika ada lanjutan (chunks 2..N), otomatis sambung sebagai reply thread berantai
  let lastPublishedId = rootId;
  for (let i = 1; i < chunks.length; i++) {
    await sleep(1000);
    lastPublishedId = await createAndPublishContainer({
      userId: threadsUserId,
      accessToken: token.accessToken,
      mediaType: "TEXT",
      text: chunks[i],
      replyToId: lastPublishedId,
    });
  }

  // Ambil permalink post pertama (best-effort)
  let externalUrl: string | undefined;
  try {
    const permRes = await fetch(
      `${THREADS_BASE}/${rootId}?fields=permalink&access_token=${encodeURIComponent(
        token.accessToken
      )}`
    );
    const permData = (await permRes.json()) as { permalink?: string };
    if (permData.permalink) externalUrl = permData.permalink;
  } catch {
    // Optional
  }

  return {
    status: "published",
    externalId: rootId,
    externalUrl,
  };
}
