import crypto from "crypto";
import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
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
  if (!(await isAuthenticated())) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  const { provider } = await context.params;
  const appUrl = getAppUrl(request);
  const redirectUri = `${appUrl}/api/oauth/${provider}/callback`;
  const state = crypto.randomBytes(16).toString("hex");
  const reqUrl = new URL(request.url);

  let authUrl: string;
  let tiktokCodeVerifier: string | null = null;

  switch (provider as OAuthProvider) {
    case "meta": {
      const clientId = process.env.META_APP_ID;
      if (!clientId) {
        return NextResponse.redirect(
          `${appUrl}/settings?error=${encodeURIComponent("META_APP_ID belum diisi di .env")}`
        );
      }
      const configId = process.env.META_CONFIG_ID?.trim();
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        response_type: "code",
      });
      if (configId) {
        params.set("config_id", configId);
        params.set("override_default_response_type", "true");
      } else {
        params.set(
          "scope",
          "pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish"
        );
      }
      authUrl = `https://www.facebook.com/v22.0/dialog/oauth?${params.toString()}`;
      break;
    }

    case "linkedin": {
      const clientId = process.env.LINKEDIN_CLIENT_ID;
      if (!clientId) {
        return NextResponse.redirect(
          `${appUrl}/settings?error=${encodeURIComponent("LINKEDIN_CLIENT_ID belum diisi di .env")}`
        );
      }
      const includeOrg = reqUrl.searchParams.get("org") === "1";
      const scope = includeOrg
        ? "openid profile w_member_social w_organization_social"
        : "openid profile w_member_social";
      const params = new URLSearchParams({
        response_type: "code",
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        scope,
      });
      authUrl = `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
      break;
    }

    case "tiktok": {
      const clientKey = process.env.TIKTOK_CLIENT_KEY;
      if (!clientKey) {
        return NextResponse.redirect(
          `${appUrl}/settings?error=${encodeURIComponent("TIKTOK_CLIENT_KEY belum diisi di .env")}`
        );
      }
      const includeDirect =
        reqUrl.searchParams.get("direct") === "1" ||
        process.env.TIKTOK_ENABLE_DIRECT_POST === "true";
      const scope = includeDirect
        ? "user.info.basic,video.upload,video.publish"
        : "user.info.basic,video.upload";

      // TikTok Login Kit v2 PKCE (code_verifier + S256 hex code_challenge)
      tiktokCodeVerifier = crypto.randomBytes(32).toString("hex");
      const codeChallenge = crypto
        .createHash("sha256")
        .update(tiktokCodeVerifier)
        .digest("hex");

      const params = new URLSearchParams({
        client_key: clientKey,
        response_type: "code",
        scope,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
      });
      authUrl = `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}`;
      break;
    }

    case "threads": {
      const appId = process.env.THREADS_APP_ID;
      if (!appId) {
        return NextResponse.redirect(
          `${appUrl}/settings?error=${encodeURIComponent("THREADS_APP_ID belum diisi di .env / Vercel")}`
        );
      }
      const params = new URLSearchParams({
        client_id: appId,
        redirect_uri: redirectUri,
        scope:
          "threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights",
        response_type: "code",
        state,
      });
      authUrl = `https://threads.net/oauth/authorize?${params.toString()}`;
      break;
    }

    default:
      return NextResponse.redirect(
        `${appUrl}/settings?error=${encodeURIComponent("Provider OAuth tidak dikenal.")}`
      );
  }

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(`oauth_state_${provider}`, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  if (tiktokCodeVerifier) {
    res.cookies.set("oauth_verifier_tiktok", tiktokCodeVerifier, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }
  if (provider === "threads") {
    const accountParam = reqUrl.searchParams.get("account");
    const targetProvider =
      accountParam === "catatancompany" ? "threads_catatancompany" : "threads";
    res.cookies.set("oauth_threads_target", targetProvider, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }
  if (provider === "meta") {
    const accountParam = reqUrl.searchParams.get("account");
    const targetProvider =
      accountParam === "catatancompany" ? "meta_catatancompany" : "meta";
    res.cookies.set("oauth_meta_target", targetProvider, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 600,
    });
  }
  return res;
}
