import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { generateArticleFromVideo } from "@/lib/ai-article";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      videoUrl?: string;
      caption?: string;
      fileName?: string;
    };

    if (!body.videoUrl) {
      return NextResponse.json({ error: "videoUrl wajib diisi." }, { status: 400 });
    }

    const article = await generateArticleFromVideo({
      videoUrl: body.videoUrl,
      caption: body.caption ?? "",
      fileName: body.fileName,
    });

    return NextResponse.json({ ok: true, article });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal generate artikel dari video.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
