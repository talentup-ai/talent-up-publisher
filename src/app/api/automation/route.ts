import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export async function GET(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const sb = getSupabaseAdmin();
    const [{ data: rules, error: rulesErr }, { data: logs }] = await Promise.all([
      sb.from("automation_rules").select("*").order("created_at", { ascending: false }),
      sb.from("automation_logs").select("*").order("created_at", { ascending: false }).limit(50),
    ]);

    if (rulesErr) {
      return NextResponse.json({ error: rulesErr.message }, { status: 500 });
    }

    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
    const verifyToken = (process.env.META_WEBHOOK_VERIFY_TOKEN || process.env.CRON_SECRET || "").trim();

    return NextResponse.json({
      rules: rules ?? [],
      logs: logs ?? [],
      webhookUrl: `${appUrl}/api/webhooks/meta`,
      verifyToken,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat aturan auto-reply.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      name?: string;
      trigger_type?: "comment" | "dm";
      keywords?: string[];
      reply_comment_text?: string;
      dm_text?: string;
    };

    const name = (body.name ?? "").trim();
    const triggerType = body.trigger_type === "dm" ? "dm" : "comment";
    const replyComment = (body.reply_comment_text ?? "").trim();
    const dmText = (body.dm_text ?? "").trim();
    const keywords = (body.keywords ?? [])
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);

    if (!name) {
      return NextResponse.json({ error: "Nama aturan wajib diisi." }, { status: 400 });
    }
    if (triggerType === "comment" && !replyComment && !dmText) {
      return NextResponse.json(
        { error: "Isi minimal Balasan Komentar Publik atau Pesan DM Otomatis." },
        { status: 400 }
      );
    }
    if (triggerType === "dm" && !dmText) {
      return NextResponse.json({ error: "Pesan Balasan DM wajib diisi." }, { status: 400 });
    }

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("automation_rules")
      .insert({
        name,
        platform: "instagram",
        trigger_type: triggerType,
        keywords,
        reply_comment_text: triggerType === "comment" ? replyComment : "",
        dm_text: dmText,
        is_active: true,
      })
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, rule: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal membuat aturan auto-reply.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
