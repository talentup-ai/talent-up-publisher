import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth";
import { createPresignedVideoUpload } from "@/lib/r2";

export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { fileName?: string };
    const safeName = (body.fileName || `catatancompany-reels-${Date.now()}.mp4`)
      .replace(/[^a-zA-Z0-9._-]/g, "_");
    const upload = await createPresignedVideoUpload(safeName, "video/mp4");
    return NextResponse.json({
      ok: true,
      uploadUrl: upload.uploadUrl,
      r2Key: upload.key,
      publicUrl: upload.publicUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membuat signed upload URL.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
