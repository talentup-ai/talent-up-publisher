import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { deleteR2Object } from "@/lib/r2";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const sb = getSupabaseAdmin();

    const { data: post } = await sb.from("posts").select("r2_key, r2_deleted_at").eq("id", id).maybeSingle();
    if (post && !post.r2_deleted_at && post.r2_key) {
      try {
        await deleteR2Object(post.r2_key);
      } catch (err) {
        console.warn("[DELETE post] gagal hapus objek R2:", err);
      }
    }

    const { error } = await sb.from("posts").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghapus post.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
