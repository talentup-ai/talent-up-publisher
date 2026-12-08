# Panduan Setup Talent Up Content Hub (100% Gratis, Aman Official API, Tanpa VPS)

Panduan ini berisi seluruh langkah yang perlu kamu lakukan **satu kali di awal**. Kamu tidak perlu mengaktifkan semua 5 platform sekaligus — cukup aktifkan infrastruktur dasar (Langkah 1–4), lalu tambahkan platform satu per satu sesuai kebutuhan.

---

## Langkah 1 — Setup Supabase (Database + Video Storage Gratis, Tanpa Kartu Kredit)

1. Buka [supabase.com](https://supabase.com) → **Start your project** → buat project baru (pilih region terdekat, misal Singapore).
2. Di sidebar kiri, buka **SQL Editor** → **New query**.
3. Copy-paste seluruh isi file `supabase/schema.sql`, lalu klik **Run**.
   *(SQL ini otomatis membuat tabel database sekaligus bucket publik `videos` di Supabase Storage — video maks 50 MB dan otomatis dihapus setelah selesai publish!)*
4. Buka **Project Settings → API**, catat:
   - `SUPABASE_URL` (contoh: `https://zrzctkvtzhwefbgeeouc.supabase.co` — **tanpa** `/rest/v1/`)
   - `SUPABASE_SERVICE_ROLE_KEY` (bagian `service_role`, klik *Reveal* — jangan bagikan ke publik).

---

## Langkah 3 — Generate Kunci Keamanan Lokal

Jalankan perintah berikut di terminal (PowerShell / CMD):

```powershell
# Generate ENCRYPTION_KEY (64 karakter hex)
node -e "console.log('ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"

# Generate CRON_SECRET
node -e "console.log('CRON_SECRET=' + require('crypto').randomBytes(24).toString('hex'))"
```

Simpan hasilnya untuk dimasukkan ke `.env.local` (saat tes lokal) dan ke **Vercel Environment Variables**.

---

## Langkah 4 — Deploy Gratis ke Vercel & Aktifkan GitHub Actions Cron

1. Push folder project ini ke repository **GitHub** milikmu (boleh *Private* repo).
2. Buka [vercel.com](https://vercel.com) → **Add New Project** → pilih repo GitHub tersebut.
3. Di bagian **Environment Variables**, masukkan:
   - `NEXT_PUBLIC_APP_URL` → isi setelah deploy pertama (contoh: `https://talent-up-hub.vercel.app`)
   - `APP_PASSWORD` → password login dashboard pilihanmu
   - `ENCRYPTION_KEY`, `CRON_SECRET`
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`
   - (Tambahkan kredensial API platform di Langkah 5 saat sudah siap)
4. Klik **Deploy**. Setelah dapat URL Vercel (misal `https://talent-up-hub.vercel.app`), update `NEXT_PUBLIC_APP_URL` di Vercel lalu **Redeploy**.
5. Di repository GitHub kamu, buka **Settings → Secrets and variables → Actions → New repository secret**, tambahkan 2 secret:
   - `APP_URL` = `https://talent-up-hub.vercel.app` (tanpa `/` di akhir)
   - `CRON_SECRET` = sama persis dengan `CRON_SECRET` di Vercel
6. Buka tab **Actions** di GitHub dan pastikan workflow **Talent Up Scheduled Publisher** aktif. Sekarang scheduler otomatis jalan 24/7 tiap 15 menit tanpa VPS!

---

## Langkah 5 — Daftar Official API Platform (Gratis, Bisa Bertahap)

Ganti `https://DOMAIN-KAMU` di bawah ini dengan URL Vercel kamu (atau `http://localhost:3000` saat tes lokal).

### A. Meta — Instagram Reels (+Collab) & Facebook Reels (Paling Cepat & Pasti Jalan)
1. Pastikan akun IG Talent Up bertipe **Business/Creator** dan sudah terhubung ke **Facebook Page Talent Up**.
2. Buka [developers.facebook.com](https://developers.facebook.com) → **My Apps → Create App** → pilih **Other → Business**.
3. Tambahkan produk **Facebook Login for Business**.
4. Di **Facebook Login for Business → Settings**, tambahkan **Valid OAuth Redirect URIs**:
   `https://DOMAIN-KAMU/api/oauth/meta/callback`
5. Buka **App Settings → Basic**, ambil:
   - `META_APP_ID`
   - `META_APP_SECRET`
6. *(Untuk pemakaian akun sendiri, mode Development sudah cukup tanpa perlu App Review publik).*
7. Catatan IG Collab: setelah Reels ter-publish, akun IG pribadimu tetap perlu tap **Accept** di notifikasi Instagram (aturan resmi Instagram).

### B. YouTube Shorts (Google Cloud)
1. Buka [console.cloud.google.com](https://console.cloud.google.com) → buat project baru.
2. Buka **APIs & Services → Library** → cari & aktifkan **YouTube Data API v3**.
3. Buka **APIs & Services → OAuth consent screen**:
   - Pilih **External**, isi nama app, lalu di bagian **Test users** tambahkan email Google channel Talent Up.
4. Buka **APIs & Services → Credentials → Create Credentials → OAuth client ID** (Web application):
   - Authorized redirect URI: `https://DOMAIN-KAMU/api/oauth/youtube/callback`
   - Catat `GOOGLE_CLIENT_ID` dan `GOOGLE_CLIENT_SECRET`.
5. *Catatan Audit*: Project baru akan membuat upload via API menjadi `Private` secara default sampai kamu mengajukan [YouTube API Compliance Audit](https://support.google.com/youtube/contact/yt_api_form) (gratis). Sementara menunggu audit, kamu bisa set default YouTube Privacy ke `Private` di halaman Settings.

### C. LinkedIn Video
1. Buka [linkedin.com/developers](https://www.linkedin.com/developers/) → **Create app**.
2. Di tab **Products**, klik **Request access** pada:
   - **Sign In with LinkedIn using OpenID Connect** (instant)
   - **Share on LinkedIn** (instant — untuk posting ke profil pribadi)
   - *(Opsional untuk Company Page)*: **Community Management API** (memerlukan form review LinkedIn).
3. Di tab **Auth**, tambahkan **Authorized redirect URLs**:
   `https://DOMAIN-KAMU/api/oauth/linkedin/callback`
4. Catat `LINKEDIN_CLIENT_ID` dan `LINKEDIN_CLIENT_SECRET`.

### D. TikTok
1. Buka [developers.tiktok.com](https://developers.tiktok.com) → buat App baru.
2. Tambahkan produk **Login Kit** dan **Content Posting API**.
3. Di pengaturan Redirect URI, tambahkan:
   `https://DOMAIN-KAMU/api/oauth/tiktok/callback`
4. Catat `TIKTOK_CLIENT_KEY` dan `TIKTOK_CLIENT_SECRET`.
5. Di halaman **Settings** web app, biarkan Mode TikTok di **Draft / Inbox** dulu agar langsung jalan (video masuk notifikasi Draft TikTok HP kamu). Ubah ke **Direct Post** jika app TikTok kamu sudah lolos produksi/audit.

### E. Artikel Portfolio SEO & GEO (`nugrohoamdalportfolio.dpdns.org`) + Gemini AI
1. Isi `PORTFOLIO_API_SECRET` di `.env.local` / Vercel dengan nilai secret yang sama persis seperti yang terpasang di Vercel `backend-assistant`.
2. Endpoint default sudah otomatis mengarah ke `https://backend-assistant-one.vercel.app/api/articles/publish`.
3. Ambil API key gratis di [aistudio.google.com](https://aistudio.google.com/apikey) lalu isi ke `GEMINI_API_KEY` agar sistem bisa menonton/mendengarkan video dan otomatis menulis artikel SEO & GEO Bahasa Indonesia.

---

## Menjalankan Secara Lokal (Opsional)

```powershell
copy .env.example .env.local
# Edit .env.local dan isi kredensial
npm run dev
```

Buka `http://localhost:3000`, login pakai `APP_PASSWORD`, lalu hubungkan akun di menu **Settings & API**.
