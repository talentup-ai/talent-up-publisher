---
name: valid-job-finder
description: Zero-token public job scanner & link validator for @catatancompany (Talent Up). Finds active, scam-free, Indonesia-eligible (onsite/hybrid ID or remote open to ID/APAC/Worldwide) roles across public ATS APIs (Greenhouse, Lever, Ashby, Workable) and guest job listings, verifies live apply links/emails, pairs same-industry backups, and syncs to Supabase via GitHub Actions.
---

# Valid Job Finder (`@catatancompany`)

## Tujuan & Audiens
Menemukan dan memvalidasi lowongan kerja umum (entry-level sampai experienced) yang:
1. **Relevan untuk Indonesia:** onsite/hybrid di Indonesia, atau remote yang terbuka untuk Indonesia, APAC, SEA, atau Worldwide.
2. **Aktif & Valid:** lolos pengecekan URL live (bukan `404`/`410`/`5xx`, bukan redirect ke halaman `/404` atau generic home, dan bebas frasa penutupan seperti `"no longer accepting applications"` / `"lowongan sudah ditutup"`).
3. **Bebas Scam:** menolak pola MLM, biaya pendaftaran/pelatihan/seragam, komisi murni, atau gaji IDR di bawah batas wajar bila dicantumkan.
4. **Zero-VPS & Gratis:** hanya memakai REST API publik ATS tanpa LLM token, berjalan di GitHub Actions runner (`cron-catatancompany-jobs.yml`), dan menyimpan antrean/riwayat anti-duplikasi di Supabase (`job_post_queue`).

## Sumber Data
1. **Public ATS JSON APIs** (daftar di `watchlist.json`):
   - Greenhouse: `https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true`
   - Lever: `https://api.lever.co/v0/postings/{token}?mode=json`
   - Ashby: `https://api.ashbyhq.com/posting-api/job-board/{token}`
   - Workable: `https://apply.workable.com/api/v1/widget/accounts/{token}`
2. **LinkedIn Guest Job Search** (opsional saat `--include-linkedin`, default aktif di `--dry-run` / `--sync`):
   - Endpoint publik guest tanpa login (`seeMoreJobPostings/search`) untuk lokasi `Indonesia` & `Remote`, dibatasi lowongan 14 hari terakhir.

## Filter Kelayakan & Anti-Scam
- Menolak remote terkunci negara lain (`US only`, `EU only`, `UK only`, `EMEA only`, `Canada only`, `LATAM only`, dll.) kecuali eksplisit mencantumkan `Indonesia`, `APAC`, `Asia`, atau `Worldwide`.
- Menolak kata kunci scam Indonesia/Inggris: `biaya registrasi`, `uang seragam`, `bayar di awal`, `transfer biaya`, `mlm`, `money game`, `komisi murni`, `tanpa ijazah` + `cepat kaya`, `deposit awal`.
- Menolak lowongan dengan indikasi jam kerja ekstrem atau gaji eksplisit `< Rp 2.500.000/bulan`.
- Mendeteksi metode apply:
  - **`url`**: URL apply resmi yang terverifikasi aktif.
  - **`email`**: hanya bila lowongan mencantumkan alamat email rekrutmen yang valid (`careers@`, `recruitment@`, `hr@`, `jobs@`, `talent@`, dll.) tanpa link apply utama.

## Penggunaan CLI (Linux / Windows / GitHub Actions)
- **Dry-run (scan + validasi live, tanpa tulis DB/Threads):**
  ```bash
  node .agents/skills/valid-job-finder/scan-jobs.mjs --dry-run
  ```
- **Sync ke Supabase lewat Vercel API (dipakai GitHub Actions):**
  ```bash
  APP_URL=https://... CRON_SECRET=... node .agents/skills/valid-job-finder/scan-jobs.mjs --sync
  ```
- **Opsi tambahan:**
  - `--limit <n>` (default `12`)
  - `--board <nama>` (filter 1 perusahaan di watchlist)
  - `--no-linkedin` (scan public ATS saja)

## Alur Integrasi 2 Hari di `@catatancompany`
- **Day 1 (`17:30 WIB`, Senin / Rabu / Jumat):** teaser 1 loker unggulan (hanya tipe remote/onsite & industri, murni pemancing interaksi, tanpa link apply/jualan).
- **Day 2 (`17:30 WIB`, Selasa / Kamis / Sabtu):** re-verify URL/email loker yang di-teaser. Bila masih aktif -> drop loker (link resmi, atau email + format subjek saja tanpa link apply) + 1 baris halus ke `https://careerclarity-app.vercel.app/`. Bila expired/tutup -> otomatis ganti dengan loker valid cadangan dari industri yang sama.
- **Anti-duplikasi:** `dedup_key` unik disimpan permanen di tabel Supabase `job_post_queue` (bukan file JSON lokal).
