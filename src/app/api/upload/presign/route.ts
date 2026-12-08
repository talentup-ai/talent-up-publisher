import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { createPresignedVideoUpload } from "@/lib/r2";

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { fileName?: string; contentType?: string };
    if (!body.fileName) {
      return NextResponse.json({ error: "fileName wajib diisi." }, { status: 400 });
    }

    const presigned = await createPresignedVideoUpload(
      body.fileName,
      body.contentType || "video/mp4"
    );
    return NextResponse.json(presigned);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membuat presigned upload URL.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
