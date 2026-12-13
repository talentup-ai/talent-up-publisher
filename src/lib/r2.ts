import crypto from "crypto";
import { getSupabaseAdmin } from "./supabase";

export const STORAGE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || "videos";

async function ensureBucketExists() {
  const sb = getSupabaseAdmin();
  const { data: buckets } = await sb.storage.listBuckets();
  const exists = (buckets ?? []).some((b) => b.id === STORAGE_BUCKET || b.name === STORAGE_BUCKET);
  if (!exists) {
    const { error } = await sb.storage.createBucket(STORAGE_BUCKET, {
      public: true,
      fileSizeLimit: 52428800, // 50 MB (batas Supabase Free Tier)
      allowedMimeTypes: [
        "video/mp4",
        "video/quicktime",
        "video/webm",
        "video/x-m4v",
        "image/jpeg",
        "image/png",
        "image/webp",
      ],
    });
    if (error && !error.message.toLowerCase().includes("already exists")) {
      throw new Error(`Gagal membuat bucket Supabase Storage "${STORAGE_BUCKET}": ${error.message}`);
    }
  }
}

export async function createPresignedVideoUpload(fileName: string, _contentType: string) {
  const sb = getSupabaseAdmin();
  await ensureBucketExists();

  const safeExt = (fileName.split(".").pop() || "mp4").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  const key = `uploads/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${safeExt || "mp4"}`;

  const { data, error } = await sb.storage.from(STORAGE_BUCKET).createSignedUploadUrl(key);
  if (error || !data?.signedUrl) {
    throw new Error(`Gagal membuat signed upload URL Supabase: ${error?.message || "unknown"}`);
  }

  const { data: pub } = sb.storage.from(STORAGE_BUCKET).getPublicUrl(key);

  return {
    key,
    uploadUrl: data.signedUrl,
    publicUrl: pub.publicUrl,
  };
}

export async function deleteR2Objects(keys: string[]): Promise<void> {
  const uniqueKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  if (uniqueKeys.length === 0) return;
  const sb = getSupabaseAdmin();
  const { error } = await sb.storage.from(STORAGE_BUCKET).remove(uniqueKeys);
  if (error) {
    throw new Error(`Gagal menghapus media dari Supabase Storage: ${error.message}`);
  }
}

export async function deleteR2Object(key: string): Promise<void> {
  await deleteR2Objects([key]);
}
