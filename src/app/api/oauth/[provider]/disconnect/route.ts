import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function POST(
  _request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { provider } = await context.params;
    const sb = getSupabaseAdmin();
    const { error } = await sb.from("oauth_tokens").delete().eq("provider", provider);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memutus koneksi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
