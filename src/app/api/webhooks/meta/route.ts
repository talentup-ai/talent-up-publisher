import crypto from "crypto";
import { NextResponse } from "next/server";
import { decryptSecret, timingSafeEqualStr } from "@/lib/crypto";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import type { AutomationRule } from "@/lib/types";

const GRAPH_BASE = "https://graph.facebook.com/v22.0";

function getVerifyToken(): string {
  return (process.env.META_WEBHOOK_VERIFY_TOKEN || process.env.CRON_SECRET || "").trim();
}

function verifyMetaSignature(rawBody: string, signatureHeader: string | null): boolean {
  const appSecret = process.env.META_APP_SECRET?.trim();
  if (!appSecret || !signatureHeader) return false;
  const expected =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(rawBody, "utf8").digest("hex");
  return timingSafeEqualStr(expected, signatureHeader);
}

function matchesRule(rule: AutomationRule, incomingText: string): boolean {
  if (!rule.keywords || rule.keywords.length === 0) return true;
  const normalized = incomingText.toLowerCase();
  return rule.keywords.some((kw) => {
    const clean = kw.trim().toLowerCase();
    return clean.length > 0 && normalized.includes(clean);
  });
}

interface ResolvedMetaToken {
  provider: "meta" | "meta_catatancompany";
  userToken: string;
  pageOrUserToken: string;
  igUserId: string;
}

async function getAllMetaTokens(): Promise<{
  byIgId: Map<string, ResolvedMetaToken>;
  primary: ResolvedMetaToken | null;
}> {
  const byIgId = new Map<string, ResolvedMetaToken>();
  const [mainTok, ccTok] = await Promise.all([
    getDecryptedOAuthToken("meta"),
    getDecryptedOAuthToken("meta_catatancompany"),
  ]);

  let primary: ResolvedMetaToken | null = null;
  for (const [provider, token] of [
    ["meta", mainTok] as const,
    ["meta_catatancompany", ccTok] as const,
  ]) {
    if (!token) continue;
    const igUserId = String(token.metadata.ig_user_id || "");
    if (!igUserId) continue;
    const fbPageTokenEnc = String(token.metadata.fb_page_token_enc || "");
    const resolved: ResolvedMetaToken = {
      provider,
      userToken: token.accessToken,
      pageOrUserToken: fbPageTokenEnc ? decryptSecret(fbPageTokenEnc) : token.accessToken,
      igUserId,
    };
    byIgId.set(igUserId, resolved);
    if (provider === "meta") primary = resolved;
  }

  return { byIgId, primary: primary ?? [...byIgId.values()][0] ?? null };
}

async function alreadyProcessed(eventId: string): Promise<boolean> {
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from("automation_logs")
    .select("id")
    .eq("event_id", eventId)
    .maybeSingle();
  return Boolean(data);
}

async function recordLog(params: {
  ruleId: string | null;
  eventId: string;
  platform: string;
  triggerType: string;
  senderUsername?: string;
  incomingText?: string;
  actionTaken: string;
  status: "sent" | "failed";
  errorMessage?: string;
}) {
  const sb = getSupabaseAdmin();
  await sb.from("automation_logs").upsert(
    {
      rule_id: params.ruleId,
      event_id: params.eventId,
      platform: params.platform,
      trigger_type: params.triggerType,
      sender_username: params.senderUsername ?? null,
      incoming_text: params.incomingText
        ? Array.from(params.incomingText).slice(0, 500).join("")
        : null,
      action_taken: params.actionTaken,
      status: params.status,
      error_message: params.errorMessage ?? null,
    },
    { onConflict: "event_id" }
  );

  if (params.status === "sent" && params.ruleId) {
    const { data: rule } = await sb
      .from("automation_rules")
      .select("hit_count")
      .eq("id", params.ruleId)
      .maybeSingle();
    await sb
      .from("automation_rules")
      .update({ hit_count: (rule?.hit_count ?? 0) + 1, updated_at: new Date().toISOString() })
      .eq("id", params.ruleId);
  }
}

// 1. Handshake verifikasi Meta Webhook
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const expectedToken = getVerifyToken();
  if (mode === "subscribe" && token && expectedToken && timingSafeEqualStr(token, expectedToken)) {
    return new NextResponse(challenge ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }
  return NextResponse.json({ error: "Webhook verification failed." }, { status: 403 });
}

// 2. Event receiver dari Meta (Instagram Comments & DMs)
export async function POST(request: Request) {
  const rawBody = await request.text();
  const signature = request.headers.get("x-hub-signature-256");

  if (!verifyMetaSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  try {
    const body = JSON.parse(rawBody) as {
      object?: string;
      entry?: Array<{
        id?: string;
        changes?: Array<{
          field?: string;
          value?: {
            id?: string;
            text?: string;
            from?: { id?: string; username?: string };
            media?: { id?: string };
          };
        }>;
        messaging?: Array<{
          sender?: { id?: string };
          recipient?: { id?: string };
          message?: { mid?: string; text?: string; is_echo?: boolean };
          postback?: { mid?: string; title?: string; payload?: string };
        }>;
      }>;
    };

    if (body.object !== "instagram") {
      return NextResponse.json({ ok: true, ignored: true });
    }

    const { byIgId, primary } = await getAllMetaTokens();
    if (!primary || byIgId.size === 0) {
      return NextResponse.json({ ok: true, skipped: "Meta belum terhubung" });
    }

    const sb = getSupabaseAdmin();
    const { data: rulesData } = await sb
      .from("automation_rules")
      .select("*")
      .eq("platform", "instagram")
      .eq("is_active", true)
      .order("created_at", { ascending: true });

    const rules = (rulesData ?? []) as AutomationRule[];
    const DEFAULT_ICE_BREAKER_REPLY =
      "Halo! Terima kasih sudah menghubungi Talent Up 🙌\n\nKamu bisa langsung akses semua program Talent Up, AI Career Tools, dan informasi lengkap di sini:\nhttps://nugrohoamdalportfolio.dpdns.org/bio";
    const CATATAN_CAREERCOACH_DM =
      "Halo! Ini link langsung Career Coach AI dari Catatan Company (by Talent Up) 🙌\n\nLangsung buka di sini biar nggak salah produk:\nhttps://careerclarity-app.vercel.app/\n\nBisa bantu rapihin CV biar lolos screening, persiapan interview, sampai arah langkah karir. Kalau mau intip komunitas Talent Up & program lainnya juga ada di link bio ya!";
    const CATATAN_KEYWORD_REGEX = /\b(ai|tool|tools|link|mau|cv|cek|info|caranya|careercoach)\b/i;

    for (const entry of body.entry ?? []) {
      const meta = (entry.id ? byIgId.get(entry.id) : undefined) ?? primary;
      const isCatatan = meta.provider === "meta_catatancompany";
      const logPlatform = isCatatan ? "instagram_catatancompany" : "instagram";

      // A. Handle Instagram Comments
      for (const change of entry.changes ?? []) {
        if (change.field !== "comments") continue;
        const val = change.value;
        const commentId = val?.id;
        const text = val?.text?.trim() || "";
        const senderId = val?.from?.id || "";
        const senderUsername = val?.from?.username || "";

        // Abaikan komentar dari akun kita sendiri (anti infinite loop)
        if (!commentId || !text || senderId === meta.igUserId) continue;

        const eventId = `ig_comment:${commentId}`;
        if (await alreadyProcessed(eventId)) continue;

        const mediaId = val?.media?.id?.trim() || "";
        let matchedPostId: string | null = null;
        if (mediaId && !isCatatan) {
          const { data: jobRow } = await sb
            .from("platform_jobs")
            .select("post_id")
            .eq("external_id", mediaId)
            .in("platform", ["instagram", "instagram_trial"])
            .maybeSingle();
          matchedPostId = jobRow?.post_id ?? null;
        }

        const matched =
          (matchedPostId
            ? rules.find(
                (r) =>
                  r.trigger_type === "comment" &&
                  r.post_id === matchedPostId &&
                  matchesRule(r, text)
              )
            : undefined) ??
          rules.find((r) => r.trigger_type === "comment" && !r.post_id && matchesRule(r, text));

        // Built-in CareerCoach AI funnel untuk @catatancompany (tanpa perlu buat rule manual dulu)
        const replyCommentText = matched
          ? matched.reply_comment_text.trim()
          : isCatatan && CATATAN_KEYWORD_REGEX.test(text)
          ? "Udah dikirim ke DM ya, silakan cek inbox kamu 🙌"
          : "";
        const dmText = matched
          ? matched.dm_text.trim()
          : isCatatan && CATATAN_KEYWORD_REGEX.test(text)
          ? CATATAN_CAREERCOACH_DM
          : "";

        if (!replyCommentText && !dmText) continue;

        const actions: string[] = [];
        try {
          // 1. Balas komentar publik (jika diisi)
          if (replyCommentText) {
            const replyRes = await fetch(`${GRAPH_BASE}/${commentId}/replies`, {
              method: "POST",
              body: new URLSearchParams({
                message: replyCommentText,
                access_token: meta.userToken,
              }),
            });
            const replyData = (await replyRes.json()) as { error?: { message?: string } };
            if (!replyRes.ok) {
              throw new Error(
                `Reply komentar gagal: ${replyData.error?.message || replyRes.statusText}`
              );
            }
            actions.push("Balas Komentar");
          }

          // 2. Kirim DM otomatis ke pengomentar (Private Reply resmi Meta)
          if (dmText) {
            const dmRes = await fetch(
              `${GRAPH_BASE}/${meta.igUserId}/messages?access_token=${encodeURIComponent(
                meta.pageOrUserToken
              )}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  recipient: { comment_id: commentId },
                  message: { text: dmText },
                }),
              }
            );
            const dmData = (await dmRes.json()) as { error?: { message?: string } };
            if (!dmRes.ok) {
              throw new Error(`Kirim DM gagal: ${dmData.error?.message || dmRes.statusText}`);
            }
            actions.push("Kirim DM");
          }

          await recordLog({
            ruleId: matched?.id ?? null,
            eventId,
            platform: logPlatform,
            triggerType: "comment",
            senderUsername: senderUsername ? `@${senderUsername}` : senderId,
            incomingText: text,
            actionTaken: actions.join(" + ") || "Matched",
            status: "sent",
          });
        } catch (err) {
          await recordLog({
            ruleId: matched?.id ?? null,
            eventId,
            platform: logPlatform,
            triggerType: "comment",
            senderUsername: senderUsername ? `@${senderUsername}` : senderId,
            incomingText: text,
            actionTaken: actions.join(" + ") || "Attempted",
            status: "failed",
            errorMessage: err instanceof Error ? err.message : String(err),
          });
        }
      }

      // B. Handle Instagram Direct Messages (DM masuk) & Ice Breakers (messaging_postbacks)
      for (const msgEvent of entry.messaging ?? []) {
        const senderId = msgEvent.sender?.id || "";
        if (!senderId || senderId === meta.igUserId) continue;

        // B1. Ice Breaker / Postback button tap
        if (msgEvent.postback) {
          const title = msgEvent.postback.title?.trim() || "";
          const payload = msgEvent.postback.payload?.trim() || "";
          const postbackText = [title, payload].filter(Boolean).join(" ").trim();
          const pbId = msgEvent.postback.mid || `${senderId}:${title}:${Math.floor(Date.now() / 60000)}`;
          const eventId = `ig_postback:${pbId}`;
          if (await alreadyProcessed(eventId)) continue;

          const matched = rules.find(
            (r) => r.trigger_type === "dm" && postbackText && matchesRule(r, postbackText)
          );
          const replyText =
            matched?.dm_text?.trim() ||
            (isCatatan ? CATATAN_CAREERCOACH_DM : DEFAULT_ICE_BREAKER_REPLY);

          try {
            const dmRes = await fetch(
              `${GRAPH_BASE}/${meta.igUserId}/messages?access_token=${encodeURIComponent(
                meta.pageOrUserToken
              )}`,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  recipient: { id: senderId },
                  message: { text: replyText },
                }),
              }
            );
            const dmData = (await dmRes.json()) as { error?: { message?: string } };
            if (!dmRes.ok) {
              throw new Error(`Balas Ice Breaker gagal: ${dmData.error?.message || dmRes.statusText}`);
            }

            await recordLog({
              ruleId: matched?.id ?? null,
              eventId,
              platform: "instagram",
              triggerType: "dm",
              senderUsername: senderId,
              incomingText: `[Ice Breaker] ${title || payload || "Tapped"}`,
              actionTaken: "Balas Ice Breaker DM",
              status: "sent",
            });
          } catch (err) {
            await recordLog({
              ruleId: matched?.id ?? null,
              eventId,
              platform: "instagram",
              triggerType: "dm",
              senderUsername: senderId,
              incomingText: `[Ice Breaker] ${title || payload || "Tapped"}`,
              actionTaken: "Balas Ice Breaker DM",
              status: "failed",
              errorMessage: err instanceof Error ? err.message : String(err),
            });
          }
          continue;
        }

        // B2. Normal DM text
        const mid = msgEvent.message?.mid || "";
        const text = msgEvent.message?.text?.trim() || "";
        const isEcho = Boolean(msgEvent.message?.is_echo);

        if (!mid || !text || isEcho) continue;

        const eventId = `ig_dm:${mid}`;
        if (await alreadyProcessed(eventId)) continue;

        const matched = rules.find((r) => r.trigger_type === "dm" && matchesRule(r, text));
        if (!matched || !matched.dm_text.trim()) continue;

        try {
          const dmRes = await fetch(
            `${GRAPH_BASE}/${meta.igUserId}/messages?access_token=${encodeURIComponent(
              meta.pageOrUserToken
            )}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                recipient: { id: senderId },
                message: { text: matched.dm_text.trim() },
              }),
            }
          );
          const dmData = (await dmRes.json()) as { error?: { message?: string } };
          if (!dmRes.ok) {
            throw new Error(`Balas DM gagal: ${dmData.error?.message || dmRes.statusText}`);
          }

          await recordLog({
            ruleId: matched.id,
            eventId,
            platform: "instagram",
            triggerType: "dm",
            senderUsername: senderId,
            incomingText: text,
            actionTaken: "Balas DM Otomatis",
            status: "sent",
          });
        } catch (err) {
          await recordLog({
            ruleId: matched.id,
            eventId,
            platform: "instagram",
            triggerType: "dm",
            senderUsername: senderId,
            incomingText: text,
            actionTaken: "Balas DM Otomatis",
            status: "failed",
            errorMessage: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[Meta Webhook error]:", err);
    return NextResponse.json({ ok: true });
  }
}
