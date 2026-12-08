import { getDecryptedOAuthToken, saveOAuthToken } from "@/lib/supabase";
import type { PublishInput, PublishResult } from "@/lib/types";

async function getValidYouTubeAccessToken(): Promise<string> {
  const token = await getDecryptedOAuthToken("youtube");
  if (!token) {
    throw new Error("Akun YouTube belum terhubung. Hubungkan di halaman Settings.");
  }

  const expiresAtMs = token.expiresAt ? new Date(token.expiresAt).getTime() : 0;
  const needsRefresh = !expiresAtMs || Date.now() > expiresAtMs - 5 * 60 * 1000;

  if (!needsRefresh) {
    return token.accessToken;
  }

  if (!token.refreshToken) {
    throw new Error("Refresh token YouTube tidak tersedia. Hubungkan ulang YouTube di Settings.");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("GOOGLE_CLIENT_ID dan GOOGLE_CLIENT_SECRET belum dikonfigurasi.");
  }

  const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: token.refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const refreshData = (await refreshRes.json()) as {
    access_token?: string;
    expires_in?: number;
    error_description?: string;
    error?: string;
  };

  if (!refreshRes.ok || !refreshData.access_token) {
    throw new Error(
      `Gagal refresh token YouTube: ${refreshData.error_description || refreshData.error || refreshRes.statusText}`
    );
  }

  const newExpiresAt = new Date(Date.now() + (refreshData.expires_in ?? 3600) * 1000).toISOString();
  await saveOAuthToken({
    provider: "youtube",
    accessToken: refreshData.access_token,
    refreshToken: token.refreshToken,
    expiresAt: newExpiresAt,
    accountName: token.accountName,
    metadata: token.metadata,
  });

  return refreshData.access_token;
}

function ensureShortsTag(text: string): string {
  if (/#shorts\b/i.test(text)) return text;
  return text.trim() ? `${text.trim()}\n\n#Shorts` : "#Shorts";
}

export async function publishYouTubeShort(input: PublishInput): Promise<PublishResult> {
  const accessToken = await getValidYouTubeAccessToken();

  // Unduh video dari Cloudflare R2
  const videoRes = await fetch(input.post.video_url);
  if (!videoRes.ok) {
    throw new Error(`Gagal mengunduh video dari R2 (${videoRes.status}).`);
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());
  const contentType = videoRes.headers.get("content-type") || "video/mp4";

  const scheduledDate = new Date(input.job.scheduled_at);
  const isFuture = scheduledDate.getTime() > Date.now() + 2 * 60 * 1000;
  const useNativeSchedule = isFuture && input.settings.youtube_default_privacy === "public";

  const title = (input.title || input.post.file_name.replace(/\.[^.]+$/, "")).trim().slice(0, 95);
  const description = ensureShortsTag(input.caption);

  const metadata = {
    snippet: {
      title: /#shorts\b/i.test(title) ? title : `${title} #Shorts`.slice(0, 100),
      description,
      categoryId: "22",
    },
    status: useNativeSchedule
      ? {
          privacyStatus: "private",
          publishAt: scheduledDate.toISOString(),
          selfDeclaredMadeForKids: false,
        }
      : {
          privacyStatus: input.settings.youtube_default_privacy,
          selfDeclaredMadeForKids: false,
        },
  };

  // 1. Inisiasi Resumable Upload
  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Length": String(videoBuffer.byteLength),
        "X-Upload-Content-Type": contentType,
      },
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube init upload gagal (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new Error("YouTube tidak mengembalikan resumable upload URL.");
  }

  // 2. Kirim file video
  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Length": String(videoBuffer.byteLength),
      "Content-Type": contentType,
    },
    body: videoBuffer,
  });

  const putData = (await putRes.json()) as {
    id?: string;
    error?: { message?: string };
  };

  if (!putRes.ok || !putData.id) {
    throw new Error(`YouTube upload video gagal: ${putData.error?.message || putRes.statusText}`);
  }

  return {
    status: useNativeSchedule ? "scheduled_native" : "published",
    externalId: putData.id,
    externalUrl: `https://youtube.com/shorts/${putData.id}`,
  };
}
