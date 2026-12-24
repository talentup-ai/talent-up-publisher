import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { publishCatatanCompanyIgFeed } from "@/lib/catatancompany-engine";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { postId?: string };
    const postId = body.postId?.trim();
    if (!postId) {
      return NextResponse.json({ error: "postId wajib diisi." }, { status: 400 });
    }
    const result = await publishCatatanCompanyIgFeed(postId);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal share ke Instagram Feed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
