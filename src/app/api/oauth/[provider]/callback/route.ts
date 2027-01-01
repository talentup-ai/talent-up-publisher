import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import { saveOAuthToken } from "@/lib/supabase";
import type { OAuthProvider } from "@/lib/types";

function getAppUrl(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;
  return new URL(request.url).origin;
}

export async function GET(
  request: Request,
  context: { params: Promise<{ provider: string }> }
) {
  const { provider } = await context.params;
  const appUrl = getAppUrl(request);
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error_description") || url.searchParams.get("error");

  if (oauthError) {
    return NextResponse.redirect(
      `${appUrl}/settings?error=${encodeURIComponent(`OAuth ${provider} dibatalkan: ${oauthError}`)}`
    );
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get(`oauth_state_${provider}`)?.value;
  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(
      `${appUrl}/settings?error=${encodeURIComponent("State OAuth tidak valid atau sudah kedaluwarsa. Coba lagi.")}`
    );
  }

  const redirectUri = `${appUrl}/api/oauth/${provider}/callback`;

  try {
    switch (provider as OAuthProvider) {
      case "meta": {
        const appId = process.env.META_APP_ID!;
        const appSecret = process.env.META_APP_SECRET!;

        // 1. Tukar code -> short-lived user token
        const tokenRes = await fetch(
          `https://graph.facebook.com/v22.0/oauth/access_token?${new URLSearchParams({
            client_id: appId,
            client_secret: appSecret,
            redirect_uri: redirectUri,
            code,
          })}`
        );
        const tokenData = (await tokenRes.json()) as {
          access_token?: string;
          error?: { message?: string };
        };
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error?.message || "Gagal tukar code Meta.");
        }

        // 2. Tukar ke long-lived user token (~60 hari)
        const llRes = await fetch(
          `https://graph.facebook.com/v22.0/oauth/access_token?${new URLSearchParams({
            grant_type: "fb_exchange_token",
            client_id: appId,
            client_secret: appSecret,
            fb_exchange_token: tokenData.access_token,
          })}`
        );
        const llData = (await llRes.json()) as {
          access_token?: string;
          expires_in?: number;
        };
        const finalToken = llData.access_token || tokenData.access_token;
        const expiresAt = new Date(
          Date.now() + (llData.expires_in ?? 60 * 60 * 24 * 60) * 1000
        ).toISOString();

        // 3. Ambil Facebook Page & Instagram Business Account yang terhubung
        const pagesRes = await fetch(
          `https://graph.facebook.com/v22.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username},connected_instagram_account{id,username}&access_token=${encodeURIComponent(finalToken)}`
        );
        const pagesData = (await pagesRes.json()) as {
          data?: Array<{
            id: string;
            name: string;
            access_token: string;
            instagram_business_account?: { id: string; username?: string };
            connected_instagram_account?: { id: string; username?: string };
          }>;
        };

        const targetMetaProvider =
          cookieStore.get("oauth_meta_target")?.value === "meta_catatancompany"
            ? "meta_catatancompany"
            : "meta";

        const pages = pagesData.data ?? [];
        const isCatatanPage = (p: (typeof pages)[number]) => {
          const pname = (p.name || "").toLowerCase();
          const igU = (
            p.instagram_business_account?.username ||
            p.connected_instagram_account?.username ||
            ""
          ).toLowerCase();
          return (
            p.id === "61598109415622" ||
            p.id === "1572496785940551" ||
            pname.includes("catatan") ||
            igU.includes("catatan")
          );
        };
        const isMainTalentUpPage = (p: (typeof pages)[number]) => {
          const pname = (p.name || "").toLowerCase();
          const igU = (
            p.instagram_business_account?.username ||
            p.connected_instagram_account?.username ||
            ""
          ).toLowerCase();
          return p.id === "1091533620707500" || pname.includes("talent up") || igU.includes("talent_up");
        };

        const preferredPage =
          targetMetaProvider === "meta_catatancompany"
            ? pages.find(isCatatanPage)
            : pages.find(isMainTalentUpPage) ||
              pages.find((p) => !isCatatanPage(p) && (p.instagram_business_account?.id || p.connected_instagram_account?.id)) ||
              pages.find((p) => !isCatatanPage(p));

        let fbPageId = preferredPage?.id ?? "";
        let fbPageName = preferredPage?.name ?? "";
        let fbPageAccessToken = preferredPage?.access_token ?? "";
        let igUserId =
          preferredPage?.instagram_business_account?.id ??
          preferredPage?.connected_instagram_account?.id ??
          "";
        let igUsername =
          preferredPage?.instagram_business_account?.username ??
          preferredPage?.connected_instagram_account?.username ??
          "";

        // 4. Fallback ke debug_token -> granular_scopes (untuk Facebook Login for Business)
        if (!fbPageId || !igUserId) {
          const dbgRes = await fetch(
            `https://graph.facebook.com/v22.0/debug_token?${new URLSearchParams({
              input_token: finalToken,
              access_token: `${appId}|${appSecret}`,
            })}`
          );
          const dbgData = (await dbgRes.json().catch(() => ({}))) as {
            data?: { granular_scopes?: Array<{ scope: string; target_ids?: string[] }> };
          };
          const scopes = dbgData.data?.granular_scopes ?? [];

          if (!fbPageId) {
            const pageScope = scopes.find(
              (s) =>
                (s.scope === "pages_manage_posts" || s.scope === "pages_show_list") &&
                s.target_ids &&
                s.target_ids.length > 0
            );
            const pageIds = pageScope?.target_ids ?? [];
            const pageCandidates = await Promise.all(
              pageIds.map(async (pid) => {
                const pInfo = (await (
                  await fetch(
                    `https://graph.facebook.com/v22.0/${pid}?fields=id,name,access_token&access_token=${encodeURIComponent(finalToken)}`
                  )
                ).json()) as { id?: string; name?: string; access_token?: string };
                return { id: pInfo.id || pid, name: pInfo.name || "", access_token: pInfo.access_token || "" };
              })
            );
            const matchedPage =
              targetMetaProvider === "meta_catatancompany"
                ? pageCandidates.find((p) => p.id === "1572496785940551" || p.id === "61598109415622" || p.name.toLowerCase().includes("catatan"))
                : pageCandidates.find((p) => p.id === "1091533620707500" || p.name.toLowerCase().includes("talent up")) ||
                  pageCandidates.find((p) => !p.name.toLowerCase().includes("catatan"));
            if (matchedPage) {
              fbPageId = matchedPage.id;
              fbPageName = matchedPage.name || fbPageName;
              fbPageAccessToken = matchedPage.access_token || fbPageAccessToken;
            }
          }

          if (!igUserId) {
            const igScope = scopes.find(
              (s) =>
                (s.scope === "instagram_content_publish" || s.scope === "instagram_basic") &&
                s.target_ids &&
                s.target_ids.length > 0
            );
            const igIds = igScope?.target_ids ?? [];
            const igCandidates = await Promise.all(
              igIds.map(async (iid) => {
                const igInfo = (await (
                  await fetch(
                    `https://graph.facebook.com/v22.0/${iid}?fields=id,username&access_token=${encodeURIComponent(finalToken)}`
                  )
                ).json()) as { id?: string; username?: string };
                return { id: igInfo.id || iid, username: igInfo.username || "" };
              })
            );
            const matchedIg =
              targetMetaProvider === "meta_catatancompany"
                ? igCandidates.find((ig) => ig.id === "17841480868086176" || ig.username.toLowerCase().includes("catatan"))
                : igCandidates.find((ig) => ig.id === "17841449893005505" || ig.username.toLowerCase().includes("talent_up")) ||
                  igCandidates.find((ig) => !ig.username.toLowerCase().includes("catatan"));
            if (matchedIg) {
              igUserId = matchedIg.id;
              igUsername = matchedIg.username || igUsername;
            }
          }
        }

        const accountName = [
          igUsername ? `IG @${igUsername}` : igUserId ? `IG #${igUserId}` : null,
          fbPageName ? `FB ${fbPageName}` : null,
        ]
          .filter(Boolean)
          .join(" • ") || "Meta Connected";

        if (targetMetaProvider === "meta_catatancompany") {
          const igLower = igUsername.toLowerCase();
          const fbLower = fbPageName.toLowerCase();
          if (igLower.includes("talent_up") || (igLower && !igLower.includes("catatan") && !fbLower.includes("catatan"))) {
            throw new Error(
              `Page "Catatan Company" / IG "@catatancompany" belum terdeteksi (${accountName}). Pastikan saat login OAuth kamu mencentang Page "Catatan Company" & IG "@catatancompany" (dan biarkan Talent Up tetap tercentang juga).`
            );
          }
          if (!igUserId) {
            throw new Error(
              `IG Business/Creator @catatancompany belum ditemukan pada Page "${fbPageName || "-"}". Pastikan IG @catatancompany sudah tipe Professional & terhubung ke FB Page Catatan Company.`
            );
          }
        } else {
          const igLower = igUsername.toLowerCase();
          const fbLower = fbPageName.toLowerCase();
          if (igLower.includes("catatan") || fbLower.includes("catatan")) {
            throw new Error(
              `Page "Talent Up ID" / IG "@talent_up_id" belum terdeteksi (yang terbaca justru ${accountName}). Pastikan saat login OAuth kamu mencentang Page "Talent Up ID", IG "@talent_up_id", dan biarkan "Catatan Company" ikut tercentang juga.`
            );
          }
        }

        await saveOAuthToken({
          provider: targetMetaProvider,
          accessToken: finalToken,
          expiresAt,
          accountName,
          metadata: {
            fb_page_id: fbPageId,
            fb_page_name: fbPageName,
            fb_page_token_enc: fbPageAccessToken ? encryptSecret(fbPageAccessToken) : "",
            ig_user_id: igUserId,
            ig_username: igUsername,
          },
        });

        // Jika di popup izin Facebook kedua aset (Talent Up & Catatan Company) dicentang bersamaan,
        // sinkronkan token baru ke pasangan row lainnya agar izin tidak pernah saling mencabut.
        const otherProvider = targetMetaProvider === "meta" ? "meta_catatancompany" : "meta";
        const otherPage =
          targetMetaProvider === "meta"
            ? pages.find(isCatatanPage)
            : pages.find(
                (p) =>
                  !isCatatanPage(p) &&
                  (p.instagram_business_account?.id || p.connected_instagram_account?.id)
              ) || pages.find(isMainTalentUpPage);

        if (otherPage && otherPage.id !== fbPageId) {
          const otherIgId =
            otherPage.instagram_business_account?.id ??
            otherPage.connected_instagram_account?.id ??
            "";
          const otherIgUser =
            otherPage.instagram_business_account?.username ??
            otherPage.connected_instagram_account?.username ??
            "";
          const otherAccountName =
            [
              otherIgUser ? `IG @${otherIgUser}` : otherIgId ? `IG #${otherIgId}` : null,
              otherPage.name ? `FB ${otherPage.name}` : null,
            ]
              .filter(Boolean)
              .join(" • ") || "Meta Connected";
          await saveOAuthToken({
            provider: otherProvider,
            accessToken: finalToken,
            expiresAt,
            accountName: otherAccountName,
            metadata: {
              fb_page_id: otherPage.id,
              fb_page_name: otherPage.name,
              fb_page_token_enc: otherPage.access_token ? encryptSecret(otherPage.access_token) : "",
              ig_user_id: otherIgId,
              ig_username: otherIgUser,
            },
          });
        }
        break;
      }

      case "linkedin": {
        const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            code,
            client_id: process.env.LINKEDIN_CLIENT_ID!,
            client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
            redirect_uri: redirectUri,
          }),
        });
        const tokenData = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
        };
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || "Gagal tukar code LinkedIn.");
        }

        const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
          headers: { Authorization: `Bearer ${tokenData.access_token}` },
        });
        const profile = (await profileRes.json()) as { sub?: string; name?: string };
        const personUrn = profile.sub ? `urn:li:person:${profile.sub}` : "";

        await saveOAuthToken({
          provider: "linkedin",
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token ?? null,
          expiresAt: new Date(
            Date.now() + (tokenData.expires_in ?? 60 * 60 * 24 * 60) * 1000
          ).toISOString(),
          accountName: profile.name || "LinkedIn Account",
          metadata: { li_person_urn: personUrn },
        });
        break;
      }

      case "tiktok": {
        const codeVerifier = cookieStore.get("oauth_verifier_tiktok")?.value;
        const tokenParams = new URLSearchParams({
          client_key: process.env.TIKTOK_CLIENT_KEY!,
          client_secret: process.env.TIKTOK_CLIENT_SECRET!,
          code,
          grant_type: "authorization_code",
          redirect_uri: redirectUri,
        });
        if (codeVerifier) {
          tokenParams.set("code_verifier", codeVerifier);
        }
        const tokenRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: tokenParams,
        });
        const tokenData = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          open_id?: string;
          error_description?: string;
        };
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || "Gagal tukar code TikTok.");
        }

        let displayName = "TikTok Account";
        try {
          const userRes = await fetch(
            "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",
            { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
          );
          const userData = (await userRes.json()) as {
            data?: { user?: { display_name?: string } };
          };
          if (userData.data?.user?.display_name) {
            displayName = userData.data.user.display_name;
          }
        } catch {
          // Optional user info lookup
        }

        await saveOAuthToken({
          provider: "tiktok",
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token ?? null,
          expiresAt: new Date(Date.now() + (tokenData.expires_in ?? 86400) * 1000).toISOString(),
          accountName: displayName,
          metadata: { tt_open_id: tokenData.open_id ?? "" },
        });
        break;
      }

      case "threads": {
        const appId = process.env.THREADS_APP_ID!;
        const appSecret = process.env.THREADS_APP_SECRET!;

        // 1. Tukar code -> short-lived Threads token
        const shortRes = await fetch("https://graph.threads.net/oauth/access_token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            client_id: appId,
            client_secret: appSecret,
            grant_type: "authorization_code",
            redirect_uri: redirectUri,
            code,
          }),
        });
        const shortData = (await shortRes.json()) as {
          access_token?: string;
          user_id?: string | number;
          error_message?: string;
        };
        if (!shortRes.ok || !shortData.access_token) {
          throw new Error(shortData.error_message || "Gagal tukar code Threads.");
        }

        // 2. Tukar ke long-lived token (~60 hari)
        const llRes = await fetch(
          `https://graph.threads.net/access_token?${new URLSearchParams({
            grant_type: "th_exchange_token",
            client_secret: appSecret,
            access_token: shortData.access_token,
          })}`
        );
        const llData = (await llRes.json().catch(() => ({}))) as {
          access_token?: string;
          expires_in?: number;
        };
        const finalToken = llData.access_token || shortData.access_token;
        const expiresAt = new Date(
          Date.now() + (llData.expires_in ?? 60 * 60 * 24 * 60) * 1000
        ).toISOString();

        // 3. Ambil profil Threads (id & username)
        const meRes = await fetch(
          `https://graph.threads.net/v1.0/me?fields=id,username,name&access_token=${encodeURIComponent(
            finalToken
          )}`
        );
        const meData = (await meRes.json().catch(() => ({}))) as {
          id?: string;
          username?: string;
          name?: string;
        };
        const threadsUserId = String(meData.id || shortData.user_id || "");
        const threadsUsername = meData.username || "";

        const targetProvider =
          cookieStore.get("oauth_threads_target")?.value === "threads_catatancompany"
            ? "threads_catatancompany"
            : "threads";

        await saveOAuthToken({
          provider: targetProvider,
          accessToken: finalToken,
          expiresAt,
          accountName: threadsUsername ? `@${threadsUsername}` : meData.name || "Threads Account",
          metadata: {
            threads_user_id: threadsUserId,
            threads_username: threadsUsername,
          },
        });
        break;
      }

      default:
        throw new Error(`Provider tidak dikenal: ${provider}`);
    }

    const res = NextResponse.redirect(`${appUrl}/settings?connected=${provider}`);
    res.cookies.delete(`oauth_state_${provider}`);
    if (provider === "tiktok") {
      res.cookies.delete("oauth_verifier_tiktok");
    }
    if (provider === "threads") {
      res.cookies.delete("oauth_threads_target");
    }
    if (provider === "meta") {
      res.cookies.delete("oauth_meta_target");
    }
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghubungkan OAuth.";
    const errRes = NextResponse.redirect(`${appUrl}/settings?error=${encodeURIComponent(message)}`);
    errRes.cookies.delete(`oauth_state_${provider}`);
    if (provider === "tiktok") {
      errRes.cookies.delete("oauth_verifier_tiktok");
    }
    if (provider === "threads") {
      errRes.cookies.delete("oauth_threads_target");
    }
    if (provider === "meta") {
      errRes.cookies.delete("oauth_meta_target");
    }
    return errRes;
  }
}
