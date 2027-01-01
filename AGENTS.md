# Project Guide & Engineering Rules — Talent Up Content Hub

Dokumen ini berisi aturan teknis, arsitektur, preferensi desain, dan larangan yang wajib diikuti oleh setiap agen/developer yang melanjutkan project `talent-up-publisher`.

---

## 1. Prinsip Utama & Larangan Keras
- **100% Official API Only (Anti-Banned):** DILARANG keras menggunakan browser automation (Playwright/Puppeteer/Selenium), cookie scraping, atau unofficial API untuk login/posting ke media sosial. Semua publikasi wajib melalui Official OAuth & REST/Graph API resmi.
- **100% Gratis & Zero-VPS:** Jangan memperkenalkan layanan berbayar wajib atau komponen yang membutuhkan VPS/worker 24/7 (seperti Redis, BullMQ, Docker daemon). Aplikasi harus tetap berjalan di **Vercel (Hobby Free Tier)** + **Supabase (Free Tier)** + **GitHub Actions Cron**.
- **Keamanan Secret:** Jangan pernah menyentuh, memodifikasi, meng-commit, atau mengekspos `.env.local` / token OAuth. Semua OAuth token di database wajib terenkripsi AES-256-GCM (`src/lib/crypto.ts`).

---

## 2. Arsitektur & Infrastruktur Aktif
- **Production URL:** `https://talent-up-publisher-z5w7.vercel.app`
- **Framework:** Next.js 15 (App Router, TypeScript, Tailwind CSS v4).
- **Database & Storage:** **Supabase** (`supabase/schema.sql`) — menggunakan **Supabase Storage** (bucket publik `videos`, batas maks 50 MB/file, gratis tanpa kartu kredit). **Cloudflare R2 sudah tidak dipakai** (file `src/lib/r2.ts` dipertahankan sebagai adapter ke Supabase Storage agar import tetap konsisten).
- **Auto-Cleanup:** File media sementara di Supabase Storage (`r2_key` dan seluruh slide di `posts.media_items`) wajib otomatis dihapus lewat `deleteR2Objects()` setelah semua `platform_jobs` untuk post tersebut mencapai status terminal sukses (`published`, `scheduled_native`, `sent_to_draft`).
- **Cron 24/7 (Hybrid Prep + Publish — Free & Tepat Menit):**
  - **Preparation (GitHub Actions):** `.github/workflows/prep-morning-batch.yml` adalah **satu-satunya workflow GitHub Actions** di repo ini. Jalan **Sen/Rab/Jum `03:17 WIB` (`17 20 * * 0,2,4` UTC)** secara berantai (`scan-jobs` → `needs: scan-jobs` → `render-reels` dengan `REELS_MODE=enqueue`). Video MP4 di-upload ke Supabase Storage dan masuk tabel `catatancompany_reels_queue` untuk tayang tepat `19:00 WIB`.
  - **Publish / Alarm HTTP (`cron-job.org` gratis):** Semua endpoint `curl POST` dipicu tepat menit oleh `cron-job.org` (tidak lagi membebani GitHub Actions): `/api/cron/publish` (tiap 15/30 mnt, query `scheduled_at <= now`, paralel `Promise.allSettled`, limit 10 job/batch, budget 42s sosmed / 50s total), `/api/cron/threads-daily-digest` (`15:00 WIB`), `/api/cron/catatancompany-post` (`07:00, 11:00, 13:00, 17:30, 20:00 WIB`), `/api/cron/catatancompany-reels-publish` (Sen/Rab/Jum `19:00 WIB`), `/api/cron/catatancompany-carousel` (Sel/Kam/Min `20:30 WIB`), dan `/api/cron/catatancompany-evaluate` (`21:30` harian, `22:00` Min, `22:15` tgl 1).
  - Template reusable arsitektur ini tersimpan di `docs/WORKFLOW_TEMPLATE.md`.
- **Platform Aktif:** Instagram Reels (`instagram` Main Feed + `instagram_trial` Trial Reels), Facebook Reels/Photo, LinkedIn, TikTok, Threads, dan Artikel Portfolio. **YouTube Shorts sudah dihapus sepenuhnya** dari UI, OAuth, API, publisher, dan schema.

## 2B. Perintah Dev, Build & Struktur Folder Penting
- `npm run dev` — jalankan dev server Next.js lokal.
- `npm run typecheck` — jalankan `tsc --noEmit`.
- `npm run build` — build production Next.js.
- `npm run start` — jalankan hasil build production.
- **Struktur Utama:**
  - `src/app/` — halaman App Router (`/`, `/image`, `/text`, `/queue`, `/calendar`, `/automation`, `/settings`, `/login`).
  - `src/app/api/` — route handler (OAuth `meta`/`linkedin`/`tiktok`/`threads`, `posts`, `calendar`, `automation`, `webhooks/meta`, `cron/publish`, `cron/threads-daily-digest`, `upload/presign`, `media/[...key]`, `articles/generate`, `settings`).
  - `src/components/` — komponen UI (`BatchUploader`, `ImagePostUploader`, `CalendarView`, `QueueView`, `SettingsView`, `TextFormatToolbar`, dll).
  - `src/lib/` — helper inti (`supabase.ts`, `crypto.ts`, `auth.ts`, `r2.ts`, `ai-article.ts`, `threads-digest.ts`, `threads-utils.ts`, `types.ts`) dan `src/lib/publishers/` (`meta.ts`, `linkedin.ts`, `tiktok.ts`, `threads.ts`, `portfolio.ts`, `index.ts`).
  - `supabase/schema.sql` — skema database PostgreSQL + RLS + storage bucket `videos`.
  - `.github/workflows/` — 1 workflow preparation berantai (`prep-morning-batch.yml`).
  - `docs/WORKFLOW_TEMPLATE.md` — blueprint reusable Hybrid Prep + Publish untuk dicopy ke project lain.

---

## 3. Aturan Integrasi Platform (Verified in Production)
1. **Meta (Instagram & Facebook — `src/lib/publishers/meta.ts`):**
   - Menggunakan Facebook Login for Business (`META_CONFIG_ID`).
   - Callback (`src/app/api/oauth/[provider]/callback/route.ts`) wajib membaca `/me/accounts` DAN fallback ke `debug_token` → `granular_scopes` untuk mengekstrak `fb_page_id` & `ig_user_id`.
   - **Instagram Reels (Main Feed & Trial Reels):** Wajib menyimpan `creation_id` ke `platform_jobs.external_id` sebelum polling agar retry/cron berikutnya tidak upload ulang jika transcoding >35 detik. Mendukung **2 cabang terpisah untuk 1 video**: `instagram` (Main Feed + `collaborators` default `@nugrohoamdal`) dan `instagram_trial` (`trial_params` dengan `ig_trial_strategy`: `SS_PERFORMANCE` atau `MANUAL`, tanpa `share_to_feed` dan tanpa `collaborators`).
   - **Ad Account Isolation:** Jangan pernah meminta atau menggunakan scope iklan (`ads_management`/`ads_read`) untuk menjaga keamanan akun iklan Meta user.
2. **LinkedIn (`src/lib/publishers/linkedin.ts`):**
   - Gunakan header `LinkedIn-Version: 202602` (jangan downgrade ke `202502` yang sudah inactive).
   - **Little Text Format Escaping:** Semua teks `commentary` wajib melewati `escapeLinkedInCommentary()` (escape `\|{}@[]()<>*_~`) agar LinkedIn tidak memotong teks secara diam-diam saat bertemu tanda kurung `(`.
3. **Threads (`src/lib/publishers/threads.ts`, `src/lib/threads-utils.ts`, `src/lib/threads-digest.ts`):**
   - OAuth wajib menyertakan `threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights`.
   - Tulisan >490 karakter otomatis dipecah (`splitIntoThreadChunks`) menjadi utas bersambung menggunakan `reply_to_id`.
   - **Threads Daily Digest (`JustInCareer:`):** Jalan 1x/hari (`15:00 WIB`, dipicu via `cron-job.org`) -> `POST /api/cron/threads-daily-digest` dengan tabel `threads_daily_digests`. Jika token `threads` (akun utama **Talent Hub**) tidak terhubung/diputus, publish Threads otomatis di-skip tanpa error dan cross-post LinkedIn tetap jalan normal.
     - Format: 1 Root Hook (`JustInCareer: ...` sesuai konteks tren, ditutup frasa santai seperti *"cus kita bahas"*) + 4–5 Reply bernomor (`1.`, `2.`, `3.`, ...) per poin (<=490 karakter/reply).
     - **Cross-post LinkedIn Otomatis (non-blocking):** Setelah utas Threads sukses tayang, `formatDigestForLinkedIn()` menggabungkan hook + reply dan mengganti kata `thread`/`threads` menjadi `LinkedIn`, lalu dipublish via `publishLinkedInTextPost()` (`LinkedIn-Version: 202602`).
     - Diksi paten Threads: pakai `jobseeker` (bukan "pencari kerja"), `info dari sosmed` (bukan "pesan singkat"), `in this economy` (bukan "peluang ini"), `cus kita bahas` (bukan "simak ringkasannya").
     - **CTA wajib menyatu di reply terakhir** (bukan reply terpisah), dan **DILARANG menyebut kata "komen", "komentar", "share", atau "bagikan"** secara eksplisit — gunakan pertanyaan realita/pengalaman alami (*"Kantor kalian dapet WFA ngga?"*). Jika ada poin bertema fakta/survei/opini menarik, boleh tutup poin tersebut dengan pancingan singkat (*"Setuju ngga warga threads?"*).
     - Siklus **2 hari organik : 1 hari soft-selling** `https://careerclarity-app.vercel.app/` diselipkan halus di poin ke-3 atau ke-4 (tanpa nada jualan, zero em-dash `—`).
4. **TikTok (`src/lib/publishers/tiktok.ts`):**
   - OAuth v2 wajib memakai **PKCE** dengan `code_challenge_method=S256` format **hex** (bukan base64url) dan cookie `oauth_verifier_tiktok`.
   - Default mode adalah `DRAFT_INBOX` (scope `user.info.basic,video.upload`), bukan `DIRECT_POST`. Untuk mengaktifkan Direct Post setelah scope `video.publish` disetujui di TikTok Developer Portal, set env `TIKTOK_ENABLE_DIRECT_POST=true` di Vercel, reconnect TikTok, lalu ubah mode ke `DIRECT_POST` di `/settings`.
   - *Photo/Carousel TikTok (`post_type = 'image'`):* Menggunakan TikTok Photo API (`/v2/post/publish/content/init/`, `media_type: "PHOTO"`, `PULL_FROM_URL`) melalui proxy domain Vercel (`src/app/api/media/[...key]/route.ts`) agar tidak terkena `url_ownership_unverified`. File verifikasi `tiktokSb8eboJ5Axj2kpZNrWd9uBVwJ3qTxcIK.txt` dilayani di root (`public/`) dan di `/api/media/`.
5. **Portfolio Article SEO & GEO + Gemini AI (`src/lib/publishers/portfolio.ts`, `src/lib/ai-article.ts`):**
   - Endpoint: `POST https://backend-assistant-one.vercel.app/api/articles/publish` (header `Authorization: Bearer ${PORTFOLIO_API_SECRET}`).
   - Bersifat **non-blocking** & **idempotent** (mendukung upsert berdasarkan `slug` untuk melengkapi `social_links` lewat `syncPortfolioSocialLinksIfPublished`).
   - Gemini AI menggunakan model aktif (`gemini-3.5-flash-lite` dengan fallback `gemini-flash-latest` / `gemini-3.1-flash-lite`; jangan pakai `gemini-2.5-flash` yang sudah deprecated).
6. **Instagram Auto-Reply & Ice Breaker DM (`src/app/api/webhooks/meta/route.ts`, `/automation`, `/image`):**
   - Mendukung webhook `comments`, `messages`, dan `messaging_postbacks` (Ice Breaker membalas default dengan link `https://nugrohoamdalportfolio.dpdns.org/bio`).
   - Halaman `/image` memiliki toggle **Auto-Reply Komentar IG (ON/OFF)** inline langsung di dalam kartu konten; aturan disimpan ke `automation_rules` dengan kolom opsional `post_id` (matching per-post via `media.id` -> `platform_jobs.external_id`, fallback ke rule global `post_id IS NULL`). Auto-DM masuk langsung tetap dikelola di `/automation`.

---

## 4. Standar UI/UX & Penanganan Teks
- **UI Bahasa Indonesia:** Seluruh label UI, pesan error, dan panduan menggunakan Bahasa Indonesia yang ringkas dan jelas (kecuali istilah tombol yang disepakati user seperti `Post Now`, `Retry`, `Sync Links`, `Schedule All Ready`).
- **Tampilan Paralel + Kalender Inline:** Halaman pembuatan konten (Batch Video `/`, Single Image & Carousel `/image`, dan Text Post `/text`) harus menampilkan kartu input paralel dan menyertakan **Kalender Drag & Drop (`CalendarView`)** langsung di halaman yang sama (jangan dipisah ke tab terpisah).
- **Drag & Drop Zone Tanpa Redundansi (Batch Video & Image):** Pada `BatchUploader` (`/`) dan `ImagePostUploader` (`/image`), state awal `drafts` dimulai kosong (`[]`) dengan 1 kotak Drag & Drop utama di atas (hindari kartu kosong atau tombol tambah post redundan saat baru dibuka). Setiap drop gambar di `/image` otomatis membuat 1 kartu baru (1 gambar = Single Image, 2–10 gambar = Carousel).
- **Unicode Formatting & Safe Slicing:**
  - Gunakan `TextFormatToolbar` (`src/lib/unicode-format.ts`) untuk Bold/Italic/Bullet Unicode pada input teks/caption.
  - **Wajib** gunakan `Array.from(str).slice(...)` dan `safeUnicode()` (jangan `.slice()` langsung pada string JS) untuk memotong teks yang mengandung huruf Bold/Italic Unicode atau emoji agar tidak menghasilkan lone UTF-16 surrogate (`Empty or invalid json` di Supabase).
- **Full Caption Visibility:** Di `QueueView` dan modal `CalendarView`, tampilkan seluruh caption secara penuh (`whitespace-pre-wrap`, tanpa `line-clamp-2`).

---

## 5. Aturan Kerja untuk Remote Agents (Cloud) & Verifikasi
- **Minimal & Bersih (No Over-Engineering):** Gunakan solusi paling sederhana, singkat, dan langsung menyentuh akar masalah. Hindari abstraksi spekulatif, dependency baru yang tidak perlu, atau perubahan di luar cakupan tugas.
- **Kualitas Copywriting (non-AI):** Untuk teks/caption publik, hindari em-dash (`—`), markdown berlebih, frasa klise AI, dan aturan reveals klise.
- **Verifikasi Wajib:** Setiap perubahan kode wajib lulus `npx tsc --noEmit` (`npm run typecheck`) dan `npm run build` sebelum di-commit dan di-push ke branch `main`.
- **Disiplin Git:** Jangan commit/push `.env*` atau kredensial; pastikan `git status` bersih dari file sementara sebelum push.
