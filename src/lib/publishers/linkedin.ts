import { getAppSettings, getDecryptedOAuthToken } from "@/lib/supabase";
import type { PublishInput, PublishResult } from "@/lib/types";

const LINKEDIN_VERSION = "202602";

/**
 * LinkedIn REST /posts API (Little Text Format) akan memotong teks secara diam-diam
 * jika menemukan karakter reserved seperti ( ) [ ] { } < > | * _ ~ yang tidak di-escape.
 */
function escapeLinkedInCommentary(text: string): string {
  return text.replace(/([\\|{}@[\]()<>*_~])/g, "\\$1");
}

function linkedInHeaders(accessToken: string, extra?: Record<string, string>) {
  return {
    Authorization: `Bearer ${accessToken}`,
    "LinkedIn-Version": LINKEDIN_VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    ...extra,
  };
}

async function uploadLinkedInImage(
  accessToken: string,
  authorUrn: string,
  imageUrl: string
): Promise<string> {
  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) {
    throw new Error(`Gagal mengunduh gambar dari storage (${imgRes.status}).`);
  }
  const imgBuffer = Buffer.from(await imgRes.arrayBuffer());

  const initRes = await fetch("https://api.linkedin.com/rest/images?action=initializeUpload", {
    method: "POST",
    headers: linkedInHeaders(accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify({
      initializeUploadRequest: {
        owner: authorUrn,
      },
    }),
  });
  const initData = (await initRes.json()) as {
    value?: { uploadUrl: string; image: string };
    message?: string;
  };
  if (!initRes.ok || !initData.value?.uploadUrl || !initData.value?.image) {
    throw new Error(`LinkedIn image initializeUpload gagal: ${initData.message || initRes.statusText}`);
  }

  const putRes = await fetch(initData.value.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: imgBuffer,
  });
  if (!putRes.ok) {
    throw new Error(`LinkedIn image upload gagal (${putRes.status}).`);
  }

  return initData.value.image;
}

async function uploadLinkedInVideo(
  accessToken: string,
  authorUrn: string,
  videoUrl: string
): Promise<string> {
  const videoRes = await fetch(videoUrl);
  if (!videoRes.ok) {
    throw new Error(`Gagal mengunduh video dari storage (${videoRes.status}).`);
  }
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

  const initRes = await fetch("https://api.linkedin.com/rest/videos?action=initializeUpload", {
    method: "POST",
    headers: linkedInHeaders(accessToken, { "Content-Type": "application/json" }),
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

  const finalizeRes = await fetch("https://api.linkedin.com/rest/videos?action=finalizeUpload", {
    method: "POST",
    headers: linkedInHeaders(accessToken, { "Content-Type": "application/json" }),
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

  return videoUrn;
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

  const isTextPost = input.post.post_type === "text";
  const isImagePost = input.post.post_type === "image";
  const imageItems = (input.post.media_items ?? []).map((m) => m.url).filter(Boolean);
  const effectiveImageUrls =
    imageItems.length > 0
      ? imageItems
      : input.post.video_url?.trim()
      ? [input.post.video_url.trim()]
      : [];
  const hasMedia = isImagePost
    ? effectiveImageUrls.length > 0
    : Boolean(input.post.video_url?.trim());

  const safeTitle = Array.from(input.title || input.post.file_name || "")
    .slice(0, 120)
    .join("");

  const postBody: Record<string, unknown> = {
    author: authorUrn,
    commentary: escapeLinkedInCommentary(input.caption),
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  if (hasMedia) {
    if (isImagePost) {
      const imageUrns: string[] = [];
      for (const imgUrl of effectiveImageUrls.slice(0, 20)) {
        imageUrns.push(await uploadLinkedInImage(token.accessToken, authorUrn, imgUrl));
      }
      if (imageUrns.length === 1) {
        postBody.content = {
          media: {
            title: safeTitle,
            id: imageUrns[0],
          },
        };
      } else {
        postBody.content = {
          multiImage: {
            images: imageUrns.map((id, idx) => ({
              id,
              altText: `Slide ${idx + 1}`,
            })),
          },
        };
      }
    } else if (isTextPost) {
      const imageUrn = await uploadLinkedInImage(token.accessToken, authorUrn, input.post.video_url);
      postBody.content = {
        media: {
          title: safeTitle,
          id: imageUrn,
        },
      };
    } else {
      const videoUrn = await uploadLinkedInVideo(token.accessToken, authorUrn, input.post.video_url);
      postBody.content = {
        media: {
          title: safeTitle,
          id: videoUrn,
        },
      };
    }
  } else if (!input.caption.trim()) {
    throw new Error("Tulisan LinkedIn tidak boleh kosong.");
  }

  const postRes = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: linkedInHeaders(token.accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify(postBody),
  });

  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new Error(`LinkedIn create post gagal (${postRes.status}): ${errText}`);
  }

  const postUrn = postRes.headers.get("x-restli-id") || `urn:li:share:${Date.now()}`;

  return {
    status: "published",
    externalId: postUrn,
    externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
  };
}

/**
 * Publish teks murni (tanpa media) ke LinkedIn — dipakai oleh Daily Digest cross-post.
 */
export async function publishLinkedInTextPost(
  text: string
): Promise<{ postUrn: string; externalUrl: string }> {
  const cleanText = text.trim();
  if (!cleanText) {
    throw new Error("Tulisan LinkedIn tidak boleh kosong.");
  }

  const [token, settings] = await Promise.all([
    getDecryptedOAuthToken("linkedin"),
    getAppSettings(),
  ]);
  if (!token) {
    throw new Error("Akun LinkedIn belum terhubung. Hubungkan di halaman Settings.");
  }

  const personUrn = String(token.metadata.li_person_urn || "");
  const authorUrn =
    settings.linkedin_target_type === "organization" && settings.linkedin_organization_urn
      ? settings.linkedin_organization_urn.trim()
      : personUrn;

  if (!authorUrn) {
    throw new Error("LinkedIn Author URN tidak ditemukan. Hubungkan ulang LinkedIn di Settings.");
  }

  const postBody = {
    author: authorUrn,
    commentary: escapeLinkedInCommentary(cleanText),
    visibility: "PUBLIC",
    distribution: {
      feedDistribution: "MAIN_FEED",
      targetEntities: [],
      thirdPartyDistributionChannels: [],
    },
    lifecycleState: "PUBLISHED",
    isReshareDisabledByAuthor: false,
  };

  const postRes = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: linkedInHeaders(token.accessToken, { "Content-Type": "application/json" }),
    body: JSON.stringify(postBody),
  });

  if (!postRes.ok) {
    const errText = await postRes.text();
    throw new Error(`LinkedIn create post gagal (${postRes.status}): ${errText}`);
  }

  const postUrn = postRes.headers.get("x-restli-id") || `urn:li:share:${Date.now()}`;
  return {
    postUrn,
    externalUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
  };
}
