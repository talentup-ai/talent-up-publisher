import { getDecryptedOAuthToken, saveOAuthToken } from "@/lib/supabase";
import type { PublishInput, PublishResult } from "@/lib/types";

async function getValidTikTokAccessToken(): Promise<string> {
  const token = await getDecryptedOAuthToken("tiktok");
  if (!token) {
    throw new Error("Akun TikTok belum terhubung. Hubungkan di halaman Settings.");
  }

  const expiresAtMs = token.expiresAt ? new Date(token.expiresAt).getTime() : 0;
  const needsRefresh = !expiresAtMs || Date.now() > expiresAtMs - 5 * 60 * 1000;

  if (!needsRefresh) {
    return token.accessToken;
  }

  if (!token.refreshToken) {
    throw new Error("Refresh token TikTok tidak tersedia. Hubungkan ulang TikTok di Settings.");
  }

  const clientKey = process.env.TIKTOK_CLIENT_KEY;
  const clientSecret = process.env.TIKTOK_CLIENT_SECRET;
  if (!clientKey || !clientSecret) {
    throw new Error("TIKTOK_CLIENT_KEY dan TIKTOK_CLIENT_SECRET belum dikonfigurasi.");
  }

  const refreshRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: clientKey,
      client_secret: clientSecret,
      grant_type: "refresh_token",
      refresh_token: token.refreshToken,
    }),
  });

  const refreshData = (await refreshRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };

  if (!refreshRes.ok || !refreshData.access_token) {
    throw new Error(
      `Gagal refresh token TikTok: ${refreshData.error_description || refreshRes.statusText}`
    );
  }

  const newExpiresAt = new Date(Date.now() + (refreshData.expires_in ?? 86400) * 1000).toISOString();
  await saveOAuthToken({
    provider: "tiktok",
    accessToken: refreshData.access_token,
    refreshToken: refreshData.refresh_token || token.refreshToken,
    expiresAt: newExpiresAt,
    accountName: token.accountName,
    metadata: token.metadata,
  });

  return refreshData.access_token;
}

export async function publishTikTokVideo(input: PublishInput): Promise<PublishResult> {
  const accessToken = await getValidTikTokAccessToken();

  // Unduh video dari R2 agar bisa pakai FILE_UPLOAD (tidak butuh verifikasi domain TikTok)
  const videoRes = await fetch(input.post.video_url);
  if (!videoRes.ok) {
    throw new Error(`Gagal mengunduh video dari R2 (${videoRes.status}).`);
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
  const videoSize = videoBuffer.byteLength;

  const isDirect = input.settings.tiktok_mode === "DIRECT_POST";
  const endpoint = isDirect
    ? "https://open.tiktokapis.com/v2/post/publish/video/init/"
    : "https://open.tiktokapis.com/v2/post/publish/inbox/video/init/";

  const bodyPayload = isDirect
    ? {
        post_info: {
          title: Array.from(input.caption).slice(0, 2200).join(""),
          privacy_level: "PUBLIC_TO_EVERYONE",
          disable_duet: false,
          disable_comment: false,
          disable_stitch: false,
        },
        source_info: {
          source: "FILE_UPLOAD",
          video_size: videoSize,
          chunk_size: videoSize,
          total_chunk_count: 1,
        },
      }
    : {
        source_info: {
          source: "FILE_UPLOAD",
          video_size: videoSize,
          chunk_size: videoSize,
          total_chunk_count: 1,
        },
      };

  const initRes = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify(bodyPayload),
  });

  const initData = (await initRes.json()) as {
    data?: { publish_id?: string; upload_url?: string };
    error?: { code?: string; message?: string };
  };

  if (!initRes.ok || !initData.data?.upload_url) {
    throw new Error(
      `TikTok init gagal (${initData.error?.code || initRes.status}): ${initData.error?.message || initRes.statusText}`
    );
  }

  // Upload binary video ke upload_url TikTok
  const putRes = await fetch(initData.data.upload_url, {
    method: "PUT",
    headers: {
      "Content-Type": "video/mp4",
      "Content-Length": String(videoSize),
      "Content-Range": `bytes 0-${videoSize - 1}/${videoSize}`,
    },
    body: videoBuffer,
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    throw new Error(`TikTok upload binary gagal (${putRes.status}): ${errText}`);
  }

  return {
    status: isDirect ? "published" : "sent_to_draft",
    externalId: initData.data.publish_id,
  };
}

export async function publishTikTokPhoto(input: PublishInput): Promise<PublishResult> {
  const accessToken = await getValidTikTokAccessToken();
  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://talent-up-publisher-z5w7.vercel.app"
  ).replace(/\/$/, "");

  const items =
    (input.post.media_items ?? []).length > 0
      ? input.post.media_items!
      : input.post.video_url?.trim()
      ? [{ r2Key: input.post.r2_key, url: input.post.video_url, fileName: input.post.file_name }]
      : [];

  if (items.length === 0) {
    throw new Error("Minimal 1 gambar diperlukan untuk TikTok Photo Mode.");
  }

  const photoImages = items.slice(0, 35).map((item) => {
    if (item.r2Key) {
      return `${appUrl}/api/media/${item.r2Key}`;
    }
    return item.url;
  });

  const isDirect = input.settings.tiktok_mode === "DIRECT_POST";
  const safeTitle = Array.from(input.title || input.caption || "")
    .slice(0, 90)
    .join("");
  const safeDescription = Array.from(input.caption || "")
    .slice(0, 4000)
    .join("");

  const postInfo: Record<string, unknown> = {
    title: safeTitle,
    description: safeDescription,
  };
  if (isDirect) {
    postInfo.privacy_level = "PUBLIC_TO_EVERYONE";
    postInfo.disable_comment = false;
    postInfo.auto_add_music = true;
  }

  const initRes = await fetch("https://open.tiktokapis.com/v2/post/publish/content/init/", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json; charset=UTF-8",
    },
    body: JSON.stringify({
      post_info: postInfo,
      source_info: {
        source: "PULL_FROM_URL",
        photo_cover_index: 0,
        photo_images: photoImages,
      },
      post_mode: isDirect ? "DIRECT_POST" : "MEDIA_UPLOAD",
      media_type: "PHOTO",
    }),
  });

  const initData = (await initRes.json()) as {
    data?: { publish_id?: string };
    error?: { code?: string; message?: string };
  };

  if (!initRes.ok || initData.error?.code !== "ok" && !initData.data?.publish_id) {
    throw new Error(
      `TikTok Photo init gagal (${initData.error?.code || initRes.status}): ${
        initData.error?.message || initRes.statusText
      }`
    );
  }

  return {
    status: isDirect ? "published" : "sent_to_draft",
    externalId: initData.data?.publish_id,
  };
}
