import { getDecryptedOAuthToken } from "@/lib/supabase";
import { splitIntoThreadChunks } from "@/lib/threads-utils";
import type { PublishInput, PublishResult } from "@/lib/types";

const THREADS_BASE = "https://graph.threads.net/v1.0";

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createAndPublishContainer(params: {
  userId: string;
  accessToken: string;
  mediaType: "TEXT" | "IMAGE" | "VIDEO";
  text: string;
  mediaUrl?: string;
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
  }
  if (params.replyToId) {
    form.set("reply_to_id", params.replyToId);
  }

  // 1. Create container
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

  // 2. Untuk VIDEO / IMAGE, tunggu transcoding/processing selesai
  if (params.mediaType === "VIDEO" || params.mediaType === "IMAGE") {
    const maxAttempts = params.mediaType === "VIDEO" ? 16 : 6;
    const delayMs = params.mediaType === "VIDEO" ? 2500 : 1500;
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
    // Jeda singkat agar container TEXT siap dipublish
    await sleep(800);
  }

  // 3. Publish container
  const pubRes = await fetch(`${THREADS_BASE}/${params.userId}/threads_publish`, {
    method: "POST",
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: params.accessToken,
    }),
  });
  const pubData = (await pubRes.json()) as { id?: string; error?: { message?: string } };
  if (!pubRes.ok || !pubData.id) {
    throw new Error(
      `Threads publish gagal: ${pubData.error?.message || pubRes.statusText}`
    );
  }

  return pubData.id;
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
  const hasMedia = Boolean(input.post.video_url?.trim());
  const firstMediaType: "TEXT" | "IMAGE" | "VIDEO" = !hasMedia
    ? "TEXT"
    : isTextPost
    ? "IMAGE"
    : "VIDEO";

  // Pecah otomatis tulisan panjang (>490 karakter) menjadi beberapa utas bersambung
  const chunks = splitIntoThreadChunks(input.caption, 490);
  if (firstMediaType === "TEXT" && !chunks[0]) {
    throw new Error("Teks untuk Threads tidak boleh kosong.");
  }

  // Publish utas pertama (root post — bisa berupa TEXT, IMAGE, atau VIDEO)
  const rootId = await createAndPublishContainer({
    userId: threadsUserId,
    accessToken: token.accessToken,
    mediaType: firstMediaType,
    text: chunks[0],
    mediaUrl: hasMedia ? input.post.video_url : undefined,
  });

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
