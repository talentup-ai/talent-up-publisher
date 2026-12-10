import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { deleteR2Object } from "@/lib/r2";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const body = (await request.json()) as { scheduledAt?: string };
    if (!body.scheduledAt) {
      return NextResponse.json({ error: "scheduledAt wajib diisi." }, { status: 400 });
    }

    const parsed = new Date(body.scheduledAt);
    if (Number.isNaN(parsed.getTime())) {
      return NextResponse.json({ error: "Format tanggal tidak valid." }, { status: 400 });
    }
    const iso = parsed.toISOString();

    const sb = getSupabaseAdmin();

    // Update jadwal post induk
    const { error: postErr } = await sb
      .from("posts")
      .update({ scheduled_at: iso })
      .eq("id", id);
    if (postErr) {
      return NextResponse.json({ error: postErr.message }, { status: 500 });
    }

    // Update jadwal semua job yang masih queued atau failed
    const { data: updatedJobs, error: jobsErr } = await sb
      .from("platform_jobs")
      .update({ scheduled_at: iso, updated_at: new Date().toISOString() })
      .eq("post_id", id)
      .in("status", ["queued", "failed"])
      .select("platform, status");

    if (jobsErr) {
      return NextResponse.json({ error: jobsErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      scheduledAt: iso,
      rescheduledCount: updatedJobs?.length ?? 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengubah jadwal post.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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
