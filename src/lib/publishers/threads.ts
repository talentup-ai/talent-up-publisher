import { getDecryptedOAuthToken } from "@/lib/supabase";
import { splitIntoThreadChunks } from "@/lib/threads-utils";
import type { PublishInput, PublishResult } from "@/lib/types";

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
}): Promise<string> {
  const form = new URLSearchParams({
    media_type: params.mediaType,
    access_token: params.accessToken,
  });

  if (params.text) {
    form.set("text", params.text);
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
    await sleep(800);
  }

  return creationId;
}

async function publishThreadsContainer(
  userId: string,
  accessToken: string,
  creationId: string
): Promise<string> {
  const pubRes = await fetch(`${THREADS_BASE}/${userId}/threads_publish`, {
    method: "POST",
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: accessToken,
    }),
  });
  const pubData = (await pubRes.json()) as { id?: string; error?: { message?: string } };
  if (!pubRes.ok || !pubData.id) {
    throw new Error(`Threads publish gagal: ${pubData.error?.message || pubRes.statusText}`);
  }
  return pubData.id;
}

async function createAndPublishContainer(params: {
  userId: string;
  accessToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO";
  text: string;
  mediaUrl?: string;
  replyToId?: string;
}): Promise<string> {
  const creationId = await createThreadsContainer(params);
  return publishThreadsContainer(params.userId, params.accessToken, creationId);
}

export async function publishThreadsChain(
  messages: string[]
): Promise<{ rootId: string; permalink?: string }> {
  const cleanMessages = messages.map((m) => m.trim()).filter(Boolean);
  if (cleanMessages.length === 0) {
    throw new Error("Minimal 1 teks utas diperlukan untuk Threads.");
  }

  const token = await getDecryptedOAuthToken("threads");
  if (!token) {
    throw new Error("Akun Threads belum terhubung. Hubungkan di halaman Settings.");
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
  });

  let lastPublishedId = rootId;
  for (let i = 1; i < cleanMessages.length; i++) {
    await sleep(1000);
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

    // Publish utas pertama (root post — bisa berupa TEXT, IMAGE, atau VIDEO)
    rootId = await createAndPublishContainer({
      userId: threadsUserId,
      accessToken: token.accessToken,
      mediaType: firstMediaType,
      text: chunks[0],
      mediaUrl: hasMedia ? input.post.video_url : undefined,
    });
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
