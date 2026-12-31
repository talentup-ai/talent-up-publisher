import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth";
import { sendTelegramReport } from "@/lib/catatancompany-engine";
import { deleteR2Objects } from "@/lib/r2";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";

export const maxDuration = 60;
const GRAPH_BASE = "https://graph.facebook.com/v22.0";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

interface ReelPayload {
  videoUrl: string;
  r2Key: string;
  caption: string;
  hookTitle: string;
  segment: string;
  slot: string;
}

async function publishOneReel(params: ReelPayload): Promise<{ mediaId: string; permalink: string | null }> {
  const token = await getDecryptedOAuthToken("meta_catatancompany");
  if (!token) {
    throw new Error("IG @catatancompany (meta_catatancompany) belum terhubung di Settings.");
  }
  const igUserId = String(token.metadata.ig_user_id || "");
  const igUsername = String(token.metadata.ig_username || "").toLowerCase();
  if (!igUserId) {
    throw new Error("ig_user_id tidak ditemukan untuk meta_catatancompany.");
  }
  if (igUsername.includes("talent_up")) {
    throw new Error(
      `GUARDRAIL AKTIF: Token meta_catatancompany masih mengarah ke @${igUsername}! Silakan klik "Hubungkan Ulang" pada IG Feed di /catatancompany dan pilih HANYA Page Catatan Company.`
    );
  }

  const caption = Array.from((params.caption || "").trim()).slice(0, 2150).join("");

  // 1. Create IG Reels container
  const createRes = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
    method: "POST",
    body: new URLSearchParams({
      media_type: "REELS",
      video_url: params.videoUrl,
      caption,
      share_to_feed: "true",
      access_token: token.accessToken,
    }),
  });
  const createData = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createData.id) {
    throw new Error(
      `IG Reels container gagal: ${createData.error?.message || createRes.statusText}`
    );
  }

  const creationId = createData.id;
  let ready = false;
  for (let i = 0; i < 16; i++) {
    await sleep(2500);
    const stRes = await fetch(
      `${GRAPH_BASE}/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        token.accessToken
      )}`
    );
    const stData = (await stRes.json().catch(() => ({}))) as {
      status_code?: string;
      status?: string;
    };
    if (stData.status_code === "FINISHED") {
      ready = true;
      break;
    }
    if (stData.status_code === "ERROR" || stData.status_code === "EXPIRED") {
      throw new Error(`IG Reels processing gagal: ${stData.status || stData.status_code}`);
    }
  }
  if (!ready) {
    throw new Error("IG Reels processing timeout (>40 detik).");
  }

  // 2. Publish Reels
  const pubRes = await fetch(`${GRAPH_BASE}/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: token.accessToken,
    }),
  });
  const pubData = (await pubRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!pubRes.ok || !pubData.id) {
    throw new Error(
      `IG Reels publish gagal: ${pubData.error?.message || pubRes.statusText}`
    );
  }

  // 3. Permalink best-effort
  let permalink = "";
  try {
    const pRes = await fetch(
      `${GRAPH_BASE}/${pubData.id}?fields=permalink&access_token=${encodeURIComponent(
        token.accessToken
      )}`
    );
    const pData = (await pRes.json().catch(() => ({}))) as { permalink?: string };
    if (pData.permalink) permalink = pData.permalink;
  } catch {
    // Optional
  }

  // 4. Hapus file MP4 sementara di Supabase Storage (jaga free tier tetap bersih!)
  if (params.r2Key) {
    await deleteR2Objects([params.r2Key]).catch(() => {});
  }

  await sendTelegramReport(
    `IG Reels @catatancompany TERBIT! (slot ${params.slot})\nJudul: ${params.hookTitle}\nSegmen: ${params.segment}\nLink: ${permalink || pubData.id}`
  );

  return { mediaId: pubData.id, permalink: permalink || null };
}

export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    mode?: "enqueue" | "publish";
    scheduledAt?: string;
    videoUrl?: string;
    r2Key?: string;
    caption?: string;
    hookTitle?: string;
    segment?: string;
    slot?: string;
  } = {};

  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  // Mode 1: Simpan hasil render subuh ke antrean Supabase (tanpa publish langsung)
  if (body.mode === "enqueue") {
    const videoUrl = body.videoUrl?.trim() || "";
    if (!videoUrl) {
      return NextResponse.json({ error: "videoUrl wajib diisi untuk mode enqueue." }, { status: 400 });
    }
    const scheduledAt = body.scheduledAt ? new Date(body.scheduledAt).toISOString() : new Date().toISOString();
    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("catatancompany_reels_queue")
      .insert({
        video_url: videoUrl,
        r2_key: body.r2Key?.trim() || "",
        caption: Array.from((body.caption || "").trim()).slice(0, 2150).join(""),
        hook_title: body.hookTitle?.trim() || "Reels Drama Kantor",
        segment: body.segment?.trim() || "editorial_growth",
        slot: body.slot?.trim() || "19:00",
        scheduled_at: scheduledAt,
        status: "queued",
      })
      .select("id, scheduled_at")
      .single();

    if (error || !data) {
      return NextResponse.json({ error: `Gagal simpan antrean Reels: ${error?.message || "unknown"}` }, { status: 500 });
    }
    await sendTelegramReport(
      `IG Reels @catatancompany SIAP (Render Subuh)\nJudul: ${body.hookTitle || "-"}\nJadwal tayang: ${scheduledAt}`
    ).catch(() => {});
    return NextResponse.json({ ok: true, queued: true, id: data.id, scheduledAt: data.scheduled_at });
  }

  // Mode 2: Trigger jadwal (tanpa videoUrl) -> publish semua Reels yang sudah jatuh tempo
  if (!body.videoUrl?.trim()) {
    const sb = getSupabaseAdmin();
    const nowIso = new Date().toISOString();
    const { data: dueRows, error } = await sb
      .from("catatancompany_reels_queue")
      .select("*")
      .eq("status", "queued")
      .lte("scheduled_at", nowIso)
      .order("scheduled_at", { ascending: true })
      .limit(2);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows = dueRows ?? [];
    if (rows.length === 0) {
      return NextResponse.json({ ok: true, processed: 0, results: [] });
    }

    const results: Array<{ id: string; ok: boolean; mediaId?: string; permalink?: string | null; error?: string }> = [];
    for (const row of rows) {
      await sb
        .from("catatancompany_reels_queue")
        .update({ status: "processing", updated_at: new Date().toISOString() })
        .eq("id", row.id);
      try {
        const res = await publishOneReel({
          videoUrl: row.video_url,
          r2Key: row.r2_key || "",
          caption: row.caption || "",
          hookTitle: row.hook_title || "Reels Drama Kantor",
          segment: row.segment || "editorial_growth",
          slot: row.slot || "19:00",
        });
        await sb
          .from("catatancompany_reels_queue")
          .update({
            status: "published",
            media_id: res.mediaId,
            permalink: res.permalink,
            published_at: new Date().toISOString(),
            error_message: null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        results.push({ id: row.id, ok: true, ...res });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Publish IG Reels gagal.";
        if (row.r2_key) {
          await deleteR2Objects([row.r2_key]).catch(() => {});
        }
        await sb
          .from("catatancompany_reels_queue")
          .update({ status: "failed", error_message: message, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        await sendTelegramReport(`ERROR IG Reels @catatancompany\nDetail: ${message}`).catch(() => {});
        results.push({ id: row.id, ok: false, error: message });
      }
    }
    return NextResponse.json({ ok: true, processed: results.length, results });
  }

  // Mode 3: Publish langsung (backwards-compatible untuk run manual)
  const r2KeyToClean = body.r2Key?.trim() || "";
  try {
    const res = await publishOneReel({
      videoUrl: body.videoUrl.trim(),
      r2Key: r2KeyToClean,
      caption: body.caption || "",
      hookTitle: body.hookTitle?.trim() || "Reels Drama Kantor",
      segment: body.segment?.trim() || "editorial_growth",
      slot: body.slot?.trim() || "cron",
    });
    return NextResponse.json({ ok: true, ...res });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publish IG Reels gagal.";
    if (r2KeyToClean) {
      await deleteR2Objects([r2KeyToClean]).catch(() => {});
    }
    await sendTelegramReport(`ERROR IG Reels @catatancompany\nDetail: ${message}`).catch(() => {});
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
