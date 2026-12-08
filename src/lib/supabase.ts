import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type { AppSettings, OAuthProvider, OAuthTokenRow } from "./types";
import { decryptSecret, encryptSecret } from "./crypto";

let cachedClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error("SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi di .env");
  }
  cachedClient = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

export async function getAppSettings(): Promise<AppSettings> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("app_settings")
    .select("*")
    .eq("id", 1)
    .single();

  if (error || !data) {
    return {
      id: 1,
      default_ig_collab: "",
      tiktok_mode: "DRAFT_INBOX",
      youtube_default_privacy: "public",
      linkedin_target_type: "person",
      linkedin_organization_urn: "",
      updated_at: new Date().toISOString(),
    };
  }
  return data as AppSettings;
}

export async function saveOAuthToken(params: {
  provider: OAuthProvider;
  accessToken: string;
  refreshToken?: string | null;
  expiresAt?: string | null;
  accountName?: string | null;
  metadata?: Record<string, unknown>;
}) {
  const sb = getSupabaseAdmin();
  const row = {
    provider: params.provider,
    access_token_enc: encryptSecret(params.accessToken),
    refresh_token_enc: params.refreshToken ? encryptSecret(params.refreshToken) : null,
    expires_at: params.expiresAt ?? null,
    account_name: params.accountName ?? null,
    metadata: params.metadata ?? {},
    updated_at: new Date().toISOString(),
  };

  const { error } = await sb.from("oauth_tokens").upsert(row, { onConflict: "provider" });
  if (error) throw new Error(`Gagal menyimpan token ${params.provider}: ${error.message}`);
}

export async function getDecryptedOAuthToken(provider: OAuthProvider): Promise<{
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  accountName: string | null;
  metadata: Record<string, unknown>;
} | null> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("oauth_tokens")
    .select("*")
    .eq("provider", provider)
    .maybeSingle();

  if (error) throw new Error(`Gagal membaca token ${provider}: ${error.message}`);
  if (!data) return null;

  const row = data as OAuthTokenRow;
  return {
    accessToken: decryptSecret(row.access_token_enc),
    refreshToken: row.refresh_token_enc ? decryptSecret(row.refresh_token_enc) : null,
    expiresAt: row.expires_at,
    accountName: row.account_name,
    metadata: row.metadata ?? {},
  };
}
