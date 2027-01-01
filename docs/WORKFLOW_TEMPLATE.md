# Reusable Workflow Template: Zero-Delay Hybrid Prep + Publish (100% Free Tier)

Template arsitektur ini memisahkan **Preparation (pekerjaan berat)** dan **Publish (alarm HTTP tepat menit)** supaya:
- Jadwal tayang **tepat waktu (± detik)**, tidak pernah geser ke subuh gara-gara antrean GitHub Actions.
- Kuota **GitHub Actions Free Tier** super hemat (hanya jalan di jam sepi untuk tugas yang butuh Chrome/`ffmpeg`/Node).
- Semua proses ringan (AI text, database, REST API sosmed) jalan **100% di Vercel + Supabase**.

---

## 1. Prinsip Arsitektur

| Fase | Runner | Kapan Jalan | Kapan Dipakai |
| :--- | :--- | :--- | :--- |
| **Preparation** | **GitHub Actions** (1 workflow berantai dengan `needs:`) | Jam sepi global + menit ganjil (`20:17 UTC` = **`03:17 WIB`**) | Tugas berat saja: render video (`ffmpeg`), headless Chrome, scraping/scanning besar. Hasil disimpan ke **Supabase Storage + DB queue** dengan kolom `scheduled_at`. |
| **Publish / Trigger** | **`cron-job.org`** (gratis, HTTP `POST` tepat menit) | Sesuai jam tayang / interval 15–30 menit | Semua trigger ringan (`curl POST` ke endpoint API): publish antrean, post teks AI, digest berita, evaluasi metrik malam. |

> **Aturan emas:** Jangan pernah memakai GitHub Actions `on: schedule` hanya untuk menjalankan `curl POST` ke endpoint API.

---

## 2. Template GitHub Actions (Morning Chained Batch)

Simpan di `.github/workflows/prep-morning-batch.yml`:

```yaml
name: Morning Preparation Batch

on:
  schedule:
    # 03:17 WIB = 20:17 UTC hari sebelumnya!
    # Contoh: Sen/Rab/Jum 03:17 WIB -> Minggu/Selasa/Kamis 20:17 UTC
    - cron: "17 20 * * 0,2,4"
  workflow_dispatch:

jobs:
  stage-1-prepare-data:
    runs-on: ubuntu-latest
    timeout-minutes: 8
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Run heavy data/scan task -> save to Supabase
        env:
          APP_URL: ${{ secrets.APP_URL }}
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
        run: node scripts/stage-1.mjs

  stage-2-render-and-enqueue:
    needs: stage-1-prepare-data
    if: ${{ !cancelled() }}
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Render media, upload to Storage & enqueue scheduled_at
        env:
          APP_URL: ${{ secrets.APP_URL }}
          CRON_SECRET: ${{ secrets.CRON_SECRET }}
          MODE: "enqueue"
        run: node scripts/stage-2-render.mjs
```

### Cheat Sheet Konversi Hari & Jam (`WIB` -> `UTC`)
Karena `WIB = UTC + 7`, jam `03:17 WIB` adalah **`20:17 UTC` pada hari sebelumnya**:
- `Senin 03:17 WIB` = `Minggu (0) 20:17 UTC`
- `Rabu 03:17 WIB` = `Selasa (2) 20:17 UTC`
- `Jumat 03:17 WIB` = `Kamis (4) 20:17 UTC`
- Setiap hari `03:17 WIB` = `17 20 * * *`

---

## 3. Template Tabel Antrean Publish (Supabase)

```sql
CREATE TABLE IF NOT EXISTS media_publish_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_url TEXT NOT NULL,
  storage_key TEXT NOT NULL DEFAULT '',
  caption TEXT NOT NULL DEFAULT '',
  scheduled_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'published', 'failed')),
  external_id TEXT,
  permalink TEXT,
  error_message TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_publish_queue_due ON media_publish_queue (status, scheduled_at ASC);
ALTER TABLE media_publish_queue ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE media_publish_queue TO service_role;
```

---

## 4. Konfigurasi `cron-job.org` (Project: Talent Up Content Hub)

- **Base URL:** `https://talent-up-publisher-z5w7.vercel.app`
- **Method:** `POST`
- **Headers wajib di setiap job:**
  - `Authorization: Bearer <CRON_SECRET>`
  - `Content-Type: application/json`

| Nama Job | Endpoint Path | Jadwal (`Asia/Jakarta`) | Keterangan |
| :--- | :--- | :--- | :--- |
| `TU - Publish Queue` | `/api/cron/publish` | Tiap **15 menit** (`:00,:15,:30,:45`) | Manual post Talent Up + H-7 cek OAuth (`09:00`) |
| `TU - JustInCareer Digest` | `/api/cron/threads-daily-digest` | Setiap hari **`15:00`** | LinkedIn + Threads akun utama (Talent Hub); skip otomatis jika token diputus |
| `CC - Threads 07:00` | `/api/cron/catatancompany-post?slot=07:00` | Setiap hari **`07:00`** | Threads `@catatancompany` slot 1 |
| `CC - Threads 11:00` | `/api/cron/catatancompany-post?slot=11:00` | Setiap hari **`11:00`** | Threads `@catatancompany` slot 2 |
| `CC - Threads 13:00` | `/api/cron/catatancompany-post?slot=13:00` | Setiap hari **`13:00`** | Threads `@catatancompany` slot 3 |
| `CC - Threads 17:30` | `/api/cron/catatancompany-post?slot=17:30` | Setiap hari **`17:30`** | Threads `@catatancompany` slot 4 |
| `CC - Threads 20:00` | `/api/cron/catatancompany-post?slot=20:00` | Setiap hari **`20:00`** | Threads `@catatancompany` slot 5 |
| `CC - Reels Publish` | `/api/cron/catatancompany-reels-publish` | Sen, Rab, Jum **`19:00`** | Publish MP4 yang sudah dirender subuh (`catatancompany_reels_queue`) |
| `CC - Carousel Monograf` | `/api/cron/catatancompany-carousel` | Sel, Kam, Min **`20:30`** | IG Carousel `@catatancompany` |
| `CC - Eval Daily` | `/api/cron/catatancompany-evaluate?period=daily` | Setiap hari **`21:30`** | Evaluasi harian |
| `CC - Eval Weekly` | `/api/cron/catatancompany-evaluate?period=weekly` | Setiap Minggu **`22:00`** | Evaluasi mingguan |
| `CC - Eval Monthly` | `/api/cron/catatancompany-evaluate?period=monthly` | Tanggal 1 **`22:15`** | Evaluasi bulanan |

---

## 5. Checklist Saat Copy Template ke Project Baru
1. Buat tabel queue + RLS di Supabase.
2. Buat 1 file `.github/workflows/prep-morning-batch.yml` di jam sepi (`17 20 * * ...`).
3. Simpan secret `APP_URL` dan `CRON_SECRET` di GitHub Secrets & Vercel Environment Variables.
4. Daftarkan seluruh endpoint HTTP `POST` di `cron-job.org` dengan header `Authorization: Bearer <CRON_SECRET>`.
5. Pastikan setiap endpoint cron **idempotent** (tidak dobel post jika terpanggil ulang) dan **hapus media sementara** setelah publish sukses.
