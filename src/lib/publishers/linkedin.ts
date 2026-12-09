import { getDecryptedOAuthToken } from "@/lib/supabase";
import type { PublishInput, PublishResult } from "@/lib/types";

const LINKEDIN_VERSION = "202602";

function linkedInHeaders(accessToken: string, extra?: Record<string, string>) {
  return {
    Authorization: `Bearer ${accessToken}`,
    "LinkedIn-Version": LINKEDIN_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    ...extra,
  };
}

export async function publishLinkedInVideo(input: PublishInput): Promise<PublishResult> {
  const token = await getDecryptedOAuthToken("linkedin");
  if (!token) {
    throw new Error("Akun LinkedIn belum terhubung. Hubungkan di halaman Settings.");
  }

  const personUrn = String(token.metadata.li_person_urn || "");
  const authorUrn =
    input.settings.linkedin_target_type === "organization" && input.settings.linkedin_organization_urn
      ? input.settings.linkedin_organization_urn.trim()
      : personUrn;

  if (!authorUrn) {
    throw new Error("LinkedIn Author URN tidak ditemukan. Hubungkan ulang LinkedIn di Settings.");
  }

  // 1. Unduh video dari R2
  const videoRes = await fetch(input.post.video_url);
  if (!videoRes.ok) {
    throw new Error(`Gagal mengunduh video dari R2 (${videoRes.status}).`);
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

  // 2. Initialize Video Upload
  const initRes = await fetch("https://api.linkedin.com/rest/videos?action=initializeUpload", {
    method: "POST",
    headers: linkedInHeaders(token.accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: authorUrn,
        fileSizeBytes: videoBuffer.byteLength,
        uploadCaptions: false,
        uploadThumbnail: false,
      },
    }),
  });

  const initData = (await initRes.json()) as {
    value?: {
      video: string;
      uploadToken?: string;
      uploadInstructions: Array<{ uploadUrl: string; firstByte: number; lastByte: number }>;
    };
    message?: string;
  };

  if (!initRes.ok || !initData.value?.video) {
    throw new Error(`LinkedIn initializeUpload gagal: ${initData.message || initRes.statusText}`);
  }

  const { video: videoUrn, uploadToken = "", uploadInstructions } = initData.value;
  const uploadedPartIds: string[] = [];

  // 3. Upload tiap chunk sesuai instruksi LinkedIn
  for (const instruction of uploadInstructions) {
    const chunk = videoBuffer.subarray(instruction.firstByte, instruction.lastByte + 1);
    const partRes = await fetch(instruction.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: chunk,
    });
    if (!partRes.ok) {
      throw new Error(`LinkedIn upload chunk gagal (${partRes.status}).`);
    }
    const etag = partRes.headers.get("etag") || partRes.headers.get("ETag") || "";
    uploadedPartIds.push(etag.replace(/"/g, ""));
  }

  // 4. Finalize Upload
  const finalizeRes = await fetch("https://api.linkedin.com/rest/videos?action=finalizeUpload", {
    method: "POST",
    headers: linkedInHeaders(token.accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      finalizeUploadRequest: {
        video: videoUrn,
        uploadToken,
        uploadedPartIds,
      },
    }),
  });

  if (!finalizeRes.ok) {
    const errText = await finalizeRes.text();
    throw new Error(`LinkedIn finalizeUpload gagal (${finalizeRes.status}): ${errText}`);
  }

  // 5. Create Post dengan video tersebut
  const postRes = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: linkedInHeaders(token.accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      author: authorUrn,
      commentary: input.caption,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      content: {
        media: {
          title: (input.title || input.post.file_name).slice(0, 120),
          id: videoUrn,
        },
      },
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });

  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new Error(`LinkedIn create post gagal (${postRes.status}): ${errText}`);
  }

  const postUrn = postRes.headers.get("x-restli-id") || videoUrn;

  return {
    status: "published",
    externalId: postUrn,
    externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
  };
}
