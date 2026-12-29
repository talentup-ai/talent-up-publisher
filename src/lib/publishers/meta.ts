import { decryptSecret } from "@/lib/crypto";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import type { PublishInput, PublishResult } from "@/lib/types";

const GRAPH_VERSION = "v22.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function getMetaCredentials() {
  const token = await getDecryptedOAuthToken("meta");
  if (!token) {
    throw new Error("Akun Meta (Instagram & Facebook) belum terhubung. Hubungkan di halaman Settings.");
  }
  const igUserId = String(token.metadata.ig_user_id || "");
  const fbPageId = String(token.metadata.fb_page_id || "");
  const fbPageTokenEnc = String(token.metadata.fb_page_token_enc || "");
  const fbPageToken = fbPageTokenEnc ? decryptSecret(fbPageTokenEnc) : token.accessToken;

  return {
    userAccessToken: token.accessToken,
    igUserId,
    fbPageId,
    fbPageToken,
  };
}

function getImageUrls(input: PublishInput): string[] {
  const items = input.post.media_items ?? [];
  if (items.length > 0) {
    return items.map((m) => m.url).filter(Boolean);
  }
  return input.post.video_url?.trim() ? [input.post.video_url.trim()] : [];
}

async function waitForIgContainer(
  creationId: string,
  userAccessToken: string,
  maxAttempts: number,
  delayMs: number
): Promise<{ ready: boolean; errorStatus?: string }> {
  for (let i = 0; i < maxAttempts; i++) {
    const statusRes = await fetch(
      `${GRAPH_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        userAccessToken
      )}`
    );
    const statusData = (await statusRes.json()) as {
      status_code?: string;
      status?: string;
    };
    if (statusData.status_code === "FINISHED") {
      return { ready: true };
    }
    if (statusData.status_code === "ERROR" || statusData.status_code === "EXPIRED") {
      return { ready: false, errorStatus: statusData.status || statusData.status_code };
    }
    await sleep(delayMs);
  }
  return { ready: false };
}

async function fetchIgPermalink(mediaId: string, userAccessToken: string): Promise<string | undefined> {
  try {
    const permRes = await fetch(
      `${GRAPH_BASE}/${mediaId}?fields=permalink&access_token=${encodeURIComponent(userAccessToken)}`
    );
    const permData = (await permRes.json()) as { permalink?: string };
    return permData.permalink;
  } catch {
    return undefined;
  }
}

export async function publishInstagramImageOrCarousel(input: PublishInput): Promise<PublishResult> {
  const { userAccessToken, igUserId } = await getMetaCredentials();
  if (!igUserId) {
    throw new Error(
      "Instagram Business Account ID tidak ditemukan. Pastikan akun IG Talent Up bertipe Business/Creator dan terhubung ke Facebook Page."
    );
  }

  const imageUrls = getImageUrls(input).slice(0, 10);
  if (imageUrls.length === 0) {
    throw new Error("Minimal 1 gambar diperlukan untuk Instagram Feed/Carousel.");
  }

  const collabRaw = (input.job.ig_collab_username ?? input.settings.default_ig_collab ?? "").trim();
  const collabHandle = collabRaw.replace(/^@/, "");

  let creationId = input.job.external_id?.trim() || "";
  if (creationId) {
    try {
      const checkRes = await fetch(
        `${GRAPH_BASE}/${creationId}?fields=status_code&access_token=${encodeURIComponent(
          userAccessToken
        )}`
      );
      const checkData = (await checkRes.json()) as { status_code?: string };
      if (!checkRes.ok || checkData.status_code === "EXPIRED" || checkData.status_code === "ERROR") {
        creationId = "";
      }
    } catch {
      creationId = "";
    }
  }

  if (!creationId) {
    if (imageUrls.length === 1) {
      const params = new URLSearchParams({
        image_url: imageUrls[0],
        caption: input.caption,
        access_token: userAccessToken,
      });
      if (collabHandle) {
        params.set("collaborators", JSON.stringify([collabHandle]));
      }
      const res = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
        method: "POST",
        body: params,
      });
      const data = (await res.json()) as { id?: string; error?: { message?: string } };
      if (!res.ok || !data.id) {
        throw new Error(`Instagram create image container gagal: ${data.error?.message || res.statusText}`);
      }
      creationId = data.id;
    } else {
      const childIds: string[] = [];
      for (const url of imageUrls) {
        const childRes = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
          method: "POST",
          body: new URLSearchParams({
            image_url: url,
            is_carousel_item: "true",
            access_token: userAccessToken,
          }),
        });
        const childData = (await childRes.json()) as { id?: string; error?: { message?: string } };
        if (!childRes.ok || !childData.id) {
          throw new Error(
            `Instagram create carousel item gagal: ${childData.error?.message || childRes.statusText}`
          );
        }
        const childWait = await waitForIgContainer(childData.id, userAccessToken, 6, 1000);
        if (childWait.errorStatus) {
          throw new Error(`Instagram carousel slide gagal diproses: ${childWait.errorStatus}`);
        }
        childIds.push(childData.id);
      }

      const parentParams = new URLSearchParams({
        media_type: "CAROUSEL",
        children: childIds.join(","),
        caption: input.caption,
        access_token: userAccessToken,
      });
      if (collabHandle) {
        parentParams.set("collaborators", JSON.stringify([collabHandle]));
      }
      const parentRes = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
        method: "POST",
        body: parentParams,
      });
      const parentData = (await parentRes.json()) as { id?: string; error?: { message?: string } };
      if (!parentRes.ok || !parentData.id) {
        throw new Error(
          `Instagram create carousel container gagal: ${parentData.error?.message || parentRes.statusText}`
        );
      }
      creationId = parentData.id;
    }

    const sb = getSupabaseAdmin();
    await sb.from("platform_jobs").update({ external_id: creationId }).eq("id", input.job.id);
  }

  const wait = await waitForIgContainer(creationId, userAccessToken, 10, 1500);
  if (wait.errorStatus) {
    const sb = getSupabaseAdmin();
    await sb.from("platform_jobs").update({ external_id: null }).eq("id", input.job.id);
    throw new Error(`Instagram pemrosesan gambar gagal: ${wait.errorStatus}`);
  }
  if (!wait.ready) {
    throw new Error("Instagram masih memproses gambar. Klik Retry dalam beberapa detik.");
  }

  const publishRes = await fetch(`${GRAPH_BASE}/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: userAccessToken,
    }),
  });
  const publishData = (await publishRes.json()) as { id?: string; error?: { message?: string } };
  if (!publishRes.ok || !publishData.id) {
    throw new Error(`Instagram publish gagal: ${publishData.error?.message || publishRes.statusText}`);
  }

  const externalUrl = await fetchIgPermalink(publishData.id, userAccessToken);

  return {
    status: "published",
    externalId: publishData.id,
    externalUrl,
  };
}

export async function publishFacebookPhotoOrMulti(input: PublishInput): Promise<PublishResult> {
  const { fbPageId, fbPageToken } = await getMetaCredentials();
  if (!fbPageId) {
    throw new Error("Facebook Page ID tidak ditemukan. Hubungkan ulang Meta di halaman Settings.");
  }

  const imageUrls = getImageUrls(input).slice(0, 10);
  if (imageUrls.length === 0) {
    throw new Error("Minimal 1 gambar diperlukan untuk Facebook Photo.");
  }

  const scheduledUnix = Math.floor(new Date(input.job.scheduled_at).getTime() / 1000);
  const nowUnix = Math.floor(Date.now() / 1000);
  const deltaSeconds = scheduledUnix - nowUnix;
  const canNativeSchedule = deltaSeconds >= 12 * 60 && deltaSeconds <= 29 * 24 * 60 * 60;

  if (imageUrls.length === 1) {
    const params = new URLSearchParams({
      url: imageUrls[0],
      message: input.caption,
      access_token: fbPageToken,
    });
    if (canNativeSchedule) {
      params.set("published", "false");
      params.set("scheduled_publish_time", String(scheduledUnix));
    }

    const res = await fetch(`${GRAPH_BASE}/${fbPageId}/photos`, {
      method: "POST",
      body: params,
    });
    const data = (await res.json()) as {
      id?: string;
      post_id?: string;
      error?: { message?: string };
    };
    if (!res.ok || !data.id) {
      throw new Error(`Facebook photo publish gagal: ${data.error?.message || res.statusText}`);
    }

    const externalId = data.post_id || data.id;
    return {
      status: canNativeSchedule ? "scheduled_native" : "published",
      externalId,
      externalUrl: `https://www.facebook.com/${externalId}`,
    };
  }

  const attachedMedia: Array<{ media_fbid: string }> = [];
  for (const url of imageUrls) {
    const photoRes = await fetch(`${GRAPH_BASE}/${fbPageId}/photos`, {
      method: "POST",
      body: new URLSearchParams({
        url,
        published: "false",
        access_token: fbPageToken,
      }),
    });
    const photoData = (await photoRes.json()) as { id?: string; error?: { message?: string } };
    if (!photoRes.ok || !photoData.id) {
      throw new Error(
        `Facebook upload multi-photo gagal: ${photoData.error?.message || photoRes.statusText}`
      );
    }
    attachedMedia.push({ media_fbid: photoData.id });
  }

  const feedParams = new URLSearchParams({
    message: input.caption,
    attached_media: JSON.stringify(attachedMedia),
    access_token: fbPageToken,
  });
  if (canNativeSchedule) {
    feedParams.set("published", "false");
    feedParams.set("scheduled_publish_time", String(scheduledUnix));
  }

  const feedRes = await fetch(`${GRAPH_BASE}/${fbPageId}/feed`, {
    method: "POST",
    body: feedParams,
  });
  const feedData = (await feedRes.json()) as { id?: string; error?: { message?: string } };
  if (!feedRes.ok || !feedData.id) {
    throw new Error(
      `Facebook multi-photo feed gagal: ${feedData.error?.message || feedRes.statusText}`
    );
  }

  return {
    status: canNativeSchedule ? "scheduled_native" : "published",
    externalId: feedData.id,
    externalUrl: `https://www.facebook.com/${feedData.id}`,
  };
}

export async function publishInstagramReel(input: PublishInput): Promise<PublishResult> {
  const { userAccessToken, igUserId } = await getMetaCredentials();
  if (!igUserId) {
    throw new Error(
      "Instagram Business Account ID tidak ditemukan. Pastikan akun IG Talent Up bertipe Business/Creator dan terhubung ke Facebook Page."
    );
  }

  const isTrialPlatform = input.job.platform === "instagram_trial";
  const trialStrategy = isTrialPlatform
    ? input.job.ig_trial_strategy === "MANUAL"
      ? "MANUAL"
      : "SS_PERFORMANCE"
    : input.job.ig_trial_strategy === "MANUAL" || input.job.ig_trial_strategy === "SS_PERFORMANCE"
    ? input.job.ig_trial_strategy
    : null;

  const collabRaw = (input.job.ig_collab_username ?? input.settings.default_ig_collab ?? "").trim();
  const collabHandle = collabRaw.replace(/^@/, "");

  const createParams = new URLSearchParams({
    media_type: "REELS",
    video_url: input.post.video_url,
    caption: input.caption,
    access_token: userAccessToken,
  });

  if (trialStrategy) {
    createParams.set("trial_params", JSON.stringify({ graduation_strategy: trialStrategy }));
  } else {
    createParams.set("share_to_feed", "true");
    if (collabHandle) {
      createParams.set("collaborators", JSON.stringify([collabHandle]));
    }
  }

  let creationId = input.job.external_id?.trim() || "";

  // Jika sudah ada creation_id tersimpan dari percobaan sebelumnya, cek dulu apakah masih valid
  if (creationId) {
    try {
      const checkRes = await fetch(
        `${GRAPH_BASE}/${creationId}?fields=status_code&access_token=${encodeURIComponent(
          userAccessToken
        )}`
      );
      const checkData = (await checkRes.json()) as { status_code?: string };
      if (!checkRes.ok || checkData.status_code === "EXPIRED" || checkData.status_code === "ERROR") {
        creationId = "";
      }
    } catch {
      creationId = "";
    }
  }

  // 1. Buat media container baru hanya jika belum ada creation_id yang masih aktif
  if (!creationId) {
    const createRes = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
      method: "POST",
      body: createParams,
    });
    const createData = (await createRes.json()) as {
      id?: string;
      error?: { message?: string; error_subcode?: number };
    };
    if (!createRes.ok || !createData.id) {
      const subcodeHint =
        createData.error?.error_subcode === 2207078
          ? " (Kuota harian Trial Reels dari Instagram sudah habis — coba matikan mode Trial Reel atau coba lagi besok.)"
          : "";
      throw new Error(
        `Instagram create container gagal: ${createData.error?.message || createRes.statusText}${subcodeHint}`
      );
    }
    creationId = createData.id;

    // Simpan creation_id ke DB agar jika timeout, Retry/Cron berikutnya tinggal lanjutkan tanpa upload ulang
    const sb = getSupabaseAdmin();
    await sb.from("platform_jobs").update({ external_id: creationId }).eq("id", input.job.id);
  }

  // 2. Polling cepat sampai video selesai diproses Meta (maks ~20s agar aman di batas 42s/60s Vercel)
  let ready = false;
  let lastStatusCode = "UNKNOWN";
  for (let i = 0; i < 8; i++) {
    const statusRes = await fetch(
      `${GRAPH_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(userAccessToken)}`
    );
    const statusData = (await statusRes.json()) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };
    if (!statusRes.ok || statusData.error?.message) {
      throw new Error(
        `Instagram cek status gagal (${creationId}): ${statusData.error?.message || statusRes.statusText}`
      );
    }
    if (statusData.status_code) {
      lastStatusCode = statusData.status_code;
    }
    if (statusData.status_code === "FINISHED") {
      ready = true;
      break;
    }
    if (statusData.status_code === "ERROR" || statusData.status_code === "EXPIRED") {
      const sb = getSupabaseAdmin();
      await sb.from("platform_jobs").update({ external_id: null }).eq("id", input.job.id);
      throw new Error(`Instagram transcoding gagal: ${statusData.status || statusData.status_code}`);
    }
    await sleep(2500);
  }

  if (!ready) {
    throw new Error(
      `Instagram masih memproses video di server Meta (status: ${lastStatusCode}). Klik Retry dalam 30 detik untuk langsung publish (tanpa upload ulang).`
    );
  }

  // 3. Publish media container
  const publishParams = new URLSearchParams({
    creation_id: creationId,
    access_token: userAccessToken,
  });
  const publishRes = await fetch(`${GRAPH_BASE}/${igUserId}/media_publish`, {
    method: "POST",
    body: publishParams,
  });
  const publishData = (await publishRes.json()) as { id?: string; error?: { message?: string } };
  if (!publishRes.ok || !publishData.id) {
    throw new Error(`Instagram publish gagal: ${publishData.error?.message || publishRes.statusText}`);
  }

  // 4. Ambil permalink asli IG Reels (best-effort) untuk tombol Lihat Post & social_links Portfolio
  let externalUrl: string | undefined;
  try {
    const permRes = await fetch(
      `${GRAPH_BASE}/${publishData.id}?fields=permalink&access_token=${encodeURIComponent(userAccessToken)}`
    );
    const permData = (await permRes.json()) as { permalink?: string };
    if (permData.permalink) externalUrl = permData.permalink;
  } catch {
    // Optional
  }

  return {
    status: "published",
    externalId: publishData.id,
    externalUrl,
  };
}

export async function publishFacebookReel(input: PublishInput): Promise<PublishResult> {
  const { fbPageId, fbPageToken } = await getMetaCredentials();
  if (!fbPageId) {
    throw new Error("Facebook Page ID tidak ditemukan. Hubungkan ulang Meta di halaman Settings.");
  }

  // 1. Start upload session
  const startRes = await fetch(`${GRAPH_BASE}/${fbPageId}/video_reels`, {
    method: "POST",
    body: new URLSearchParams({
      upload_phase: "start",
      access_token: fbPageToken,
    }),
  });
  const startData = (await startRes.json()) as {
    video_id?: string;
    upload_url?: string;
    error?: { message?: string };
  };
  if (!startRes.ok || !startData.video_id || !startData.upload_url) {
    throw new Error(`Facebook Reels start gagal: ${startData.error?.message || startRes.statusText}`);
  }

  // 2. Upload via hosted file_url (Cloudflare R2 public URL)
  const uploadRes = await fetch(startData.upload_url, {
    method: "POST",
    headers: {
      Authorization: `OAuth ${fbPageToken}`,
      file_url: input.post.video_url,
    },
  });
  const uploadData = (await uploadRes.json()) as { success?: boolean; error?: { message?: string } };
  if (!uploadRes.ok || uploadData.error) {
    throw new Error(`Facebook Reels upload gagal: ${uploadData.error?.message || uploadRes.statusText}`);
  }

  // 3. Finish: gunakan native schedule jika >= 12 menit & <= 29 hari ke depan
  const scheduledUnix = Math.floor(new Date(input.job.scheduled_at).getTime() / 1000);
  const nowUnix = Math.floor(Date.now() / 1000);
  const deltaSeconds = scheduledUnix - nowUnix;
  const canNativeSchedule = deltaSeconds >= 12 * 60 && deltaSeconds <= 29 * 24 * 60 * 60;

  const finishParams = new URLSearchParams({
    upload_phase: "finish",
    video_id: startData.video_id,
    description: input.caption,
    video_state: canNativeSchedule ? "SCHEDULED" : "PUBLISHED",
    access_token: fbPageToken,
  });

  if (canNativeSchedule) {
    finishParams.set("scheduled_publish_time", String(scheduledUnix));
  }

  const finishRes = await fetch(`${GRAPH_BASE}/${fbPageId}/video_reels`, {
    method: "POST",
    body: finishParams,
  });
  const finishData = (await finishRes.json()) as { success?: boolean; error?: { message?: string } };
  if (!finishRes.ok || finishData.error) {
    throw new Error(`Facebook Reels finish gagal: ${finishData.error?.message || finishRes.statusText}`);
  }

  return {
    status: canNativeSchedule ? "scheduled_native" : "published",
    externalId: startData.video_id,
    externalUrl: `https://www.facebook.com/reel/${startData.video_id}`,
  };
}
