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

        const pages = pagesData.data ?? [];
        const preferredPage =
          pages.find((p) => p.instagram_business_account?.id || p.connected_instagram_account?.id) ||
          pages[0];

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
            if (pageScope?.target_ids?.[0]) {
              fbPageId = pageScope.target_ids[0];
              const pInfo = (await (
                await fetch(
                  `https://graph.facebook.com/v22.0/${fbPageId}?fields=id,name,access_token&access_token=${encodeURIComponent(finalToken)}`
                )
              ).json()) as { id?: string; name?: string; access_token?: string };
              fbPageName = pInfo.name || fbPageName;
              fbPageAccessToken = pInfo.access_token || fbPageAccessToken;
            }
          }

          if (!igUserId) {
            const igScope = scopes.find(
              (s) =>
                (s.scope === "instagram_content_publish" || s.scope === "instagram_basic") &&
                s.target_ids &&
                s.target_ids.length > 0
            );
            if (igScope?.target_ids?.[0]) {
              igUserId = igScope.target_ids[0];
              const igInfo = (await (
                await fetch(
                  `https://graph.facebook.com/v22.0/${igUserId}?fields=id,username&access_token=${encodeURIComponent(finalToken)}`
                )
              ).json()) as { id?: string; username?: string };
              igUsername = igInfo.username || igUsername;
            }
          }
        }

        const accountName = [
          igUsername ? `IG @${igUsername}` : igUserId ? `IG #${igUserId}` : null,
          fbPageName ? `FB ${fbPageName}` : null,
        ]
          .filter(Boolean)
          .join(" • ") || "Meta Connected";

        await saveOAuthToken({
          provider: "meta",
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
        break;
      }

      case "youtube": {
        const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: process.env.GOOGLE_CLIENT_ID!,
            client_secret: process.env.GOOGLE_CLIENT_SECRET!,
            redirect_uri: redirectUri,
            grant_type: "authorization_code",
          }),
        });
        const tokenData = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          error_description?: string;
        };
        if (!tokenRes.ok || !tokenData.access_token) {
          throw new Error(tokenData.error_description || "Gagal tukar code Google/YouTube.");
        }

        const chRes = await fetch(
          "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
          { headers: { Authorization: `Bearer ${tokenData.access_token}` } }
        );
        const chData = (await chRes.json()) as {
          items?: Array<{ id: string; snippet?: { title?: string } }>;
        };
        const channel = chData.items?.[0];

        await saveOAuthToken({
          provider: "youtube",
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token ?? null,
          expiresAt: new Date(Date.now() + (tokenData.expires_in ?? 3600) * 1000).toISOString(),
          accountName: channel?.snippet?.title || "YouTube Channel",
          metadata: { yt_channel_id: channel?.id ?? "" },
        });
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

        await saveOAuthToken({
          provider: "threads",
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
    return res;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menghubungkan OAuth.";
    return NextResponse.redirect(`${appUrl}/settings?error=${encodeURIComponent(message)}`);
  }
}
