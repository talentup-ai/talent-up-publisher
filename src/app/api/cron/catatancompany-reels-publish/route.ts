import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth";
import { sendTelegramReport } from "@/lib/catatancompany-engine";
import { deleteR2Objects } from "@/lib/r2";
import { getDecryptedOAuthToken } from "@/lib/supabase";

export const maxDuration = 60;
const GRAPH_BASE = "https://graph.facebook.com/v22.0";

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

export async function POST(request: Request) {
  if (!verifyCronSecret(request.headers.get("authorization"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let r2KeyToClean = "";
  try {
    const body = (await request.json()) as {
      videoUrl?: string;
      r2Key?: string;
      caption?: string;
      hookTitle?: string;
      segment?: string;
      slot?: string;
    };

    const videoUrl = body.videoUrl?.trim() || "";
    r2KeyToClean = body.r2Key?.trim() || "";
    const caption = Array.from((body.caption || "").trim()).slice(0, 2150).join("");
    const hookTitle = body.hookTitle?.trim() || "Reels Drama Kantor";
    const segment = body.segment?.trim() || "career";
    const slot = body.slot?.trim() || "cron";

    if (!videoUrl) {
      return NextResponse.json({ error: "videoUrl wajib diisi." }, { status: 400 });
    }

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

    // 1. Create IG Reels container
    const createRes = await fetch(`${GRAPH_BASE}/${igUserId}/media`, {
      method: "POST",
      body: new URLSearchParams({
        media_type: "REELS",
        video_url: videoUrl,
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
    if (r2KeyToClean) {
      await deleteR2Objects([r2KeyToClean]).catch(() => {});
    }

    await sendTelegramReport(
      `IG Reels @catatancompany TERBIT! (slot ${slot})\nJudul: ${hookTitle}\nSegmen: ${segment}\nLink: ${permalink || pubData.id}`
    );

    return NextResponse.json({
      ok: true,
      mediaId: pubData.id,
      permalink: permalink || null,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Publish IG Reels gagal.";
    if (r2KeyToClean) {
      await deleteR2Objects([r2KeyToClean]).catch(() => {});
    }
    await sendTelegramReport(`ERROR IG Reels @catatancompany\nDetail: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
