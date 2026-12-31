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
  provider TEXT PRIMARY KEY CHECK (provider IN ('meta', 'meta_catatancompany', 'linkedin', 'tiktok', 'threads', 'threads_catatancompany')),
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
  post_type TEXT NOT NULL DEFAULT 'video' CHECK (post_type IN ('video', 'text', 'image')),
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
  media_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE posts ADD COLUMN IF NOT EXISTS post_type TEXT NOT NULL DEFAULT 'video';
ALTER TABLE posts ADD COLUMN IF NOT EXISTS article_draft JSONB;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS canonical_article_url TEXT;
ALTER TABLE posts ADD COLUMN IF NOT EXISTS media_items JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE platform_jobs ADD COLUMN IF NOT EXISTS ig_trial_strategy TEXT;

-- 4. Job publikasi per platform untuk setiap video
CREATE TABLE IF NOT EXISTS platform_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  platform TEXT NOT NULL CHECK (platform IN ('instagram', 'instagram_trial', 'facebook', 'linkedin', 'tiktok', 'threads', 'portfolio_article')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'scheduled_native', 'published', 'sent_to_draft', 'failed')),
  custom_title TEXT,
  custom_caption TEXT,
  ig_collab_username TEXT,
  ig_trial_strategy TEXT CHECK (ig_trial_strategy IN ('MANUAL', 'SS_PERFORMANCE')),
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
  ALTER TABLE posts DROP CONSTRAINT IF EXISTS posts_post_type_check;
  ALTER TABLE posts
    ADD CONSTRAINT posts_post_type_check
    CHECK (post_type IN ('video', 'text', 'image'));
  ALTER TABLE platform_jobs DROP CONSTRAINT IF EXISTS platform_jobs_platform_check;
  ALTER TABLE platform_jobs
    ADD CONSTRAINT platform_jobs_platform_check
    CHECK (platform IN ('instagram', 'instagram_trial', 'facebook', 'linkedin', 'tiktok', 'threads', 'portfolio_article'));
  ALTER TABLE platform_jobs DROP CONSTRAINT IF EXISTS platform_jobs_ig_trial_strategy_check;
  ALTER TABLE platform_jobs
    ADD CONSTRAINT platform_jobs_ig_trial_strategy_check
    CHECK (ig_trial_strategy IN ('MANUAL', 'SS_PERFORMANCE'));
  ALTER TABLE oauth_tokens DROP CONSTRAINT IF EXISTS oauth_tokens_provider_check;
  ALTER TABLE oauth_tokens
    ADD CONSTRAINT oauth_tokens_provider_check
    CHECK (provider IN ('meta', 'meta_catatancompany', 'linkedin', 'tiktok', 'threads', 'threads_catatancompany'));
EXCEPTION WHEN others THEN
  NULL;
END $$;

-- 7. Tabel Auto-Reply Komentar & DM (Instagram / Facebook)
CREATE TABLE IF NOT EXISTS automation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID REFERENCES posts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'instagram' CHECK (platform IN ('instagram', 'facebook')),
  trigger_type TEXT NOT NULL DEFAULT 'comment' CHECK (trigger_type IN ('comment', 'dm')),
  keywords TEXT[] NOT NULL DEFAULT '{}',
  reply_comment_text TEXT NOT NULL DEFAULT '',
  dm_text TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT true,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE automation_rules ADD COLUMN IF NOT EXISTS post_id UUID REFERENCES posts(id) ON DELETE CASCADE;

CREATE TABLE IF NOT EXISTS automation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_id UUID REFERENCES automation_rules(id) ON DELETE SET NULL,
  event_id TEXT UNIQUE,
  platform TEXT NOT NULL,
  trigger_type TEXT NOT NULL,
  sender_username TEXT,
  incoming_text TEXT,
  action_taken TEXT,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_logs_created_at ON automation_logs (created_at DESC);

-- 8. Log & deduplikasi Threads Daily Digest otomatis (1x/hari jam 15:00 WIB)
CREATE TABLE IF NOT EXISTS threads_daily_digests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  digest_date DATE NOT NULL UNIQUE,
  cta_mode TEXT NOT NULL CHECK (cta_mode IN ('organic', 'soft_sell')),
  root_thread_id TEXT,
  permalink TEXT,
  root_text TEXT NOT NULL,
  replies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_links TEXT[] NOT NULL DEFAULT '{}',
  source_titles TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_threads_daily_digests_date ON threads_daily_digests (digest_date DESC);

-- 8b. Autonomous Threads Agent (@catatancompany) — config, post log & metrik insights, evaluasi 80/20 & tangga KPI
CREATE TABLE IF NOT EXISTS threads_auto_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  account_provider TEXT NOT NULL DEFAULT 'threads_catatancompany',
  enabled BOOLEAN NOT NULL DEFAULT false,
  daily_post_limit INTEGER NOT NULL DEFAULT 5 CHECK (daily_post_limit BETWEEN 1 AND 20),
  soft_sell_ratio NUMERIC NOT NULL DEFAULT 0.2 CHECK (soft_sell_ratio BETWEEN 0 AND 1),
  explore_ratio NUMERIC NOT NULL DEFAULT 0.2 CHECK (explore_ratio BETWEEN 0 AND 1),
  bio_url TEXT NOT NULL DEFAULT 'https://nugrohoamdalportfolio.dpdns.org/bio/?utm_source=catatancompany&utm_medium=bio',
  kpi_target_views INTEGER NOT NULL DEFAULT 700,
  kpi_step_pct INTEGER NOT NULL DEFAULT 10 CHECK (kpi_step_pct BETWEEN 5 AND 50),
  kpi_level INTEGER NOT NULL DEFAULT 1,
  winning_patterns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  strategy_notes TEXT NOT NULL DEFAULT '',
  last_evaluated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO threads_auto_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS threads_auto_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_date DATE NOT NULL,
  slot_label TEXT,
  pillar TEXT NOT NULL,
  content_mode TEXT NOT NULL CHECK (content_mode IN ('exploit_80', 'explore_20')),
  cta_mode TEXT NOT NULL CHECK (cta_mode IN ('organic', 'soft_sell')),
  hook_pattern TEXT,
  post_format TEXT NOT NULL DEFAULT 'single' CHECK (post_format IN ('single', 'chain')),
  root_thread_id TEXT,
  permalink TEXT,
  root_text TEXT NOT NULL,
  replies_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  views INTEGER NOT NULL DEFAULT 0,
  likes INTEGER NOT NULL DEFAULT 0,
  replies_count INTEGER NOT NULL DEFAULT 0,
  reposts INTEGER NOT NULL DEFAULT 0,
  quotes INTEGER NOT NULL DEFAULT 0,
  engagement_score NUMERIC NOT NULL DEFAULT 0,
  is_winner BOOLEAN NOT NULL DEFAULT false,
  metrics_synced_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'failed')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_threads_auto_posts_date ON threads_auto_posts (post_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_threads_auto_posts_winner ON threads_auto_posts (is_winner, engagement_score DESC);

CREATE TABLE IF NOT EXISTS threads_auto_evaluations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  period_type TEXT NOT NULL CHECK (period_type IN ('daily', 'weekly', 'monthly')),
  period_date DATE NOT NULL,
  posts_count INTEGER NOT NULL DEFAULT 0,
  avg_views NUMERIC NOT NULL DEFAULT 0,
  avg_engagement NUMERIC NOT NULL DEFAULT 0,
  kpi_target_before INTEGER NOT NULL DEFAULT 700,
  kpi_target_after INTEGER NOT NULL DEFAULT 700,
  kpi_leveled_up BOOLEAN NOT NULL DEFAULT false,
  top_winners_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  winning_patterns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  report_summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_threads_auto_evals_date ON threads_auto_evaluations (period_date DESC, created_at DESC);

-- 8c. Migrasi aman Tahap 1 (manual post sync, topic_tag, hipotesis 1 variabel, jangan diulang, followers & shadowban warning)
ALTER TABLE threads_auto_config ADD COLUMN IF NOT EXISTS avoid_patterns_json JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE threads_auto_config ADD COLUMN IF NOT EXISTS last_followers_count INTEGER;
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS hypothesis TEXT;
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS topic_tag TEXT;
ALTER TABLE threads_auto_evaluations ADD COLUMN IF NOT EXISTS followers_count INTEGER;
ALTER TABLE threads_auto_evaluations ADD COLUMN IF NOT EXISTS shadowban_warning BOOLEAN NOT NULL DEFAULT false;

-- 8d. Auto-share kartu Threads Newsprint & Brick -> Instagram Feed @catatancompany (maks 2/hari default)
ALTER TABLE threads_auto_config ADD COLUMN IF NOT EXISTS ig_feed_enabled BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE threads_auto_config ADD COLUMN IF NOT EXISTS ig_daily_limit INTEGER NOT NULL DEFAULT 2;
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS ig_media_id TEXT;
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS ig_permalink TEXT;
ALTER TABLE threads_auto_posts ADD COLUMN IF NOT EXISTS ig_posted_at TIMESTAMPTZ;

-- 8e. Info Loker Valid (@catatancompany) — persistent queue, pasangan Day 1/Day 2, cadangan industri sama & anti-duplikasi
CREATE TABLE IF NOT EXISTS job_post_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  dedup_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  company TEXT NOT NULL,
  industry TEXT NOT NULL,
  location TEXT NOT NULL,
  work_mode TEXT NOT NULL CHECK (work_mode IN ('remote', 'hybrid', 'onsite')),
  seniority TEXT,
  source_ats TEXT NOT NULL,
  apply_method TEXT NOT NULL CHECK (apply_method IN ('url', 'email')),
  apply_url TEXT,
  apply_email TEXT,
  email_subject TEXT,
  salary_text TEXT,
  summary TEXT,
  posted_date DATE,
  last_verified_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'backup', 'teased', 'dropped', 'expired', 'failed')),
  cycle_date DATE,
  paired_primary_id UUID REFERENCES job_post_queue(id) ON DELETE SET NULL,
  day1_post_id UUID REFERENCES threads_auto_posts(id) ON DELETE SET NULL,
  day2_post_id UUID REFERENCES threads_auto_posts(id) ON DELETE SET NULL,
  replaced_by_id UUID REFERENCES job_post_queue(id) ON DELETE SET NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_job_post_queue_status ON job_post_queue (status, industry, posted_date DESC);
CREATE INDEX IF NOT EXISTS idx_job_post_queue_paired ON job_post_queue (paired_primary_id);

-- 8f. Antrean IG Reels @catatancompany (dipisah dari render subuh vs publish tepat 19:00 WIB)
CREATE TABLE IF NOT EXISTS catatancompany_reels_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  video_url TEXT NOT NULL,
  r2_key TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  hook_title TEXT NOT NULL DEFAULT 'Reels Drama Kantor',
  segment TEXT NOT NULL DEFAULT 'editorial_growth',
  slot TEXT NOT NULL DEFAULT '19:00',
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'published', 'failed')),
  media_id TEXT,
  permalink TEXT,
  error_message TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cc_reels_queue_due ON catatancompany_reels_queue (status, scheduled_at ASC);

-- 9. Keamanan: aktifkan RLS (blokir akses publik anon) & berikan izin penuh khusus ke service_role
ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE oauth_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE automation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads_daily_digests ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads_auto_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads_auto_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE threads_auto_evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE job_post_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE catatancompany_reels_queue ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
