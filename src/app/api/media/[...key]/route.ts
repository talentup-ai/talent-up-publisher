import { NextResponse } from "next/server";
import { STORAGE_BUCKET } from "@/lib/r2";
import { getSupabaseAdmin } from "@/lib/supabase";

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
};

function resolveStorageKey(segments: string[]): string | null {
  if (!segments || segments.length < 2) return null;
  if (segments.some((s) => !s || s === "." || s === ".." || s.includes("\\"))) {
    return null;
  }
  const key = segments.join("/");
  if (!key.startsWith("uploads/")) return null;
  return key;
}

async function handleProxy(
  request: Request,
  context: { params: Promise<{ key: string[] }> },
  headOnly: boolean
) {
  const { key: segments } = await context.params;

  // TikTok URL prefix verification file (/api/media/tiktok...txt)
  if (segments?.length === 1 && segments[0] === "tiktokSb8eboJ5Axj2kpZNrWd9uBVwJ3qTxcIK.txt") {
    const body = "tiktok-developers-site-verification=Sb8eboJ5Axj2kpZNrWd9uBVwJ3qTxcIK";
    return new NextResponse(headOnly ? null : body, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Content-Length": String(Buffer.byteLength(body)),
      },
    });
  }

  const key = resolveStorageKey(segments);
  if (!key) {
    return NextResponse.json({ error: "Invalid media key" }, { status: 400 });
  }

  const sb = getSupabaseAdmin();
  const { data: pub } = sb.storage.from(STORAGE_BUCKET).getPublicUrl(key);
  if (!pub?.publicUrl) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const upstream = await fetch(pub.publicUrl, {
    method: headOnly ? "HEAD" : "GET",
  });
  if (!upstream.ok) {
    return NextResponse.json({ error: "Media not found" }, { status: upstream.status });
  }

  const ext = (key.split(".").pop() || "").toLowerCase();
  const contentType =
    upstream.headers.get("content-type") || CONTENT_TYPES[ext] || "application/octet-stream";
  const contentLength = upstream.headers.get("content-length");

  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "public, max-age=3600",
  });
  if (contentLength) {
    headers.set("Content-Length", contentLength);
  }

  return new NextResponse(headOnly ? null : upstream.body, {
    status: 200,
    headers,
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  return handleProxy(request, context, false);
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ key: string[] }> }
) {
  return handleProxy(request, context, true);
}
