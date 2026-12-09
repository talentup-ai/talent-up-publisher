import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { getAppSettings, getSupabaseAdmin } from "@/lib/supabase";
import type { LinkedInTargetType, TikTokMode, YouTubePrivacy } from "@/lib/types";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const settings = await getAppSettings();
    const sb = getSupabaseAdmin();
    const { data: tokens } = await sb
      .from("oauth_tokens")
      .select("provider, account_name, expires_at, metadata, updated_at");

    const envConfigured = {
      meta: Boolean(process.env.META_APP_ID && process.env.META_APP_SECRET),
      youtube: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      linkedin: Boolean(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET),
      tiktok: Boolean(process.env.TIKTOK_CLIENT_KEY && process.env.TIKTOK_CLIENT_SECRET),
      threads: Boolean(process.env.THREADS_APP_ID && process.env.THREADS_APP_SECRET),
      r2: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY),
      portfolio: Boolean(process.env.PORTFOLIO_API_SECRET || process.env.UntukSosmedPintar),
      gemini: Boolean(process.env.GEMINI_API_KEY),
    };

    const connections = (tokens ?? []).map((t) => {
      const meta = (t.metadata ?? {}) as Record<string, unknown>;
      return {
        provider: t.provider,
        accountName: t.account_name,
        expiresAt: t.expires_at,
        updatedAt: t.updated_at,
        details: {
          igUsername: meta.ig_username ?? null,
          fbPageName: meta.fb_page_name ?? null,
          liPersonUrn: meta.li_person_urn ?? null,
        },
      };
    });

    return NextResponse.json({ settings, connections, envConfigured });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      default_ig_collab?: string;
      tiktok_mode?: TikTokMode;
      youtube_default_privacy?: YouTubePrivacy;
      linkedin_target_type?: LinkedInTargetType;
      linkedin_organization_urn?: string;
    };

    const sb = getSupabaseAdmin();
    const { data, error } = await sb
      .from("app_settings")
      .upsert(
        {
          id: 1,
          default_ig_collab: (body.default_ig_collab ?? "").trim().replace(/^@/, ""),
          tiktok_mode: body.tiktok_mode === "DIRECT_POST" ? "DIRECT_POST" : "DRAFT_INBOX",
          youtube_default_privacy:
            body.youtube_default_privacy === "private" || body.youtube_default_privacy === "unlisted"
              ? body.youtube_default_privacy
              : "public",
          linkedin_target_type:
            body.linkedin_target_type === "organization" ? "organization" : "person",
          linkedin_organization_urn: (body.linkedin_organization_urn ?? "").trim(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "id" }
      )
      .select("*")
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ ok: true, settings: data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan settings.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
