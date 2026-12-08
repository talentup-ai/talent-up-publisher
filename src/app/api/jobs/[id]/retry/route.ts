import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { executePlatformJob } from "@/lib/publishers";

export const maxDuration = 60;

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const result = await executePlatformJob(id, { allowResyncPublished: true });
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menjalankan ulang job.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
