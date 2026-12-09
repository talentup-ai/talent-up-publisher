-- ============================================================================
-- Talent Up Content Hub - Supabase PostgreSQL Schema
-- Jalankan seluruh file ini di Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Pengaturan global aplikasi (singleton row id = 1)
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  default_ig_collab TEXT NOT NULL DEFAULT '',
  tiktok_mode TEXT NOT NULL DEFAULT 'DRAFT_INBOX' CHECK (tiktok_mode IN ('DRAFT_INBOX', 'DIRECT_POST')),
  youtube_default_privacy TEXT NOT NULL DEFAULT 'public' CHECK (youtube_default_privacy IN ('public', 'private', 'unlisted')),
  linkedin_target_type TEXT NOT NULL DEFAULT 'person' CHECK (linkedin_target_type IN ('person', 'organization')),
  linkedin_organization_urn TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 2. Penyimpanan OAuth token terenkripsi (AES-256-GCM)
CREATE TABLE IF NOT EXISTS oauth_tokens (
  provider TEXT PRIMARY KEY CHECK (provider IN ('meta', 'youtube', 'linkedin', 'tiktok', 'threads')),
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  expires_at TIMESTAMPTZ,
  account_name TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Daftar video yang di-upload (1 baris = 1 konten video)
CREATE TABLE IF NOT EXISTS posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_type TEXT NOT NULL DEFAULT 'video' CHECK (post_type IN ('video', 'text')),
  file_name TEXT NOT NULL,
  r2_key TEXT NOT NULL DEFAULT '',
  video_url TEXT NOT NULL DEFAULT '',
  file_size_bytes BIGINT,
  duration_seconds NUMERIC,
  global_caption TEXT NOT NULL DEFAULT '',
  scheduled_at TIMESTAMPTZ NOT NULL,
  r2_deleted_at TIMESTAMPTZ,
  article_draft JSONB,
  canonical_article_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE posts ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'video';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_draft JSONB;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS canonical_article_url TEXT;

-- 4. Job publikasi per platform untuk setiap video
CREATE TABLE IF NOT EXISTS platform_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'facebook', 'youtube', 'linkedin', 'tiktok', 'portfolio_article')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'scheduled_native', 'published', 'sent_to_draft', 'failed')),
  custom_title TEXT,
  custom_caption TEXT,
  ig_collab_username TEXT,
  scheduled_at TIMESTAMPTZ NOT NULL,
  external_id TEXT,
  external_url TEXT,
  error_message TEXT,
  locked_at TIMESTAMPTZ,
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(post_id, platform)
);

CREATE INDEX IF NOT EXISTS idx_platform_jobs_due ON platform_jobs (status, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_platform_jobs_post_id ON platform_jobs (post_id);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts (created_at DESC);

-- 5. Bucket Supabase Storage publik untuk penyimpanan video sementara (auto-delete setelah publish)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('videos', 'videos', true, 52428800)
ON CONFLICT (id) DO NOTHING;

-- 6. Migrasi constraint platform_jobs & oauth_tokens jika tabel sudah dibuat sebelumnya
DO $$
BEGIN
  ALTER TABLE platform_jobs DROP CONSTRAINT IF EXISTS platform_jobs_platform_check;
  ALTER TABLE platform_jobs
    ADD CONSTRAINT platform_jobs_platform_check
    CHECK (platform IN ('instagram', 'facebook', 'youtube', 'linkedin', 'tiktok', 'threads', 'portfolio_article'));
  ALTER TABLE oauth_tokens DROP CONSTRAINT IF EXISTS oauth_tokens_provider_check;
  ALTER TABLE oauth_tokens
    ADD CONSTRAINT oauth_tokens_provider_check
    CHECK (provider IN ('meta', 'youtube', 'linkedin', 'tiktok', 'threads'));
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- 7. Keamanan: aktifkan RLS (blokir akses publik anon) & berikan izin penuh khusus ke service_role
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_jobs ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
