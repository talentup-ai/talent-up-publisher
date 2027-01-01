import {
  fetchThreadsConversation,
  fetchThreadsFollowersCount,
  fetchThreadsPostInsights,
  fetchThreadsPublishingLimit,
  fetchThreadsUserPosts,
  publishThreadsChain,
  replyToThreadsComment,
  ThreadsReplyApiError,
} from "@/lib/publishers/threads";
import {
  getJakartaDayOfWeek,
  resolveDay2Job,
  verifyJobLive,
  type JobQueueRow,
} from "@/lib/job-finder";
import { getDecryptedOAuthToken, getSupabaseAdmin } from "@/lib/supabase";
import { buildMonographCaption, buildMonographSlides } from "@/lib/catatancompany-carousel";
import { getJakartaDateString } from "@/lib/threads-digest";

export type CatatanPillar =
  | "realita_kerja"
  | "tips_karir_cv"
  | "bocoran_hr"
  | "leadership_tim"
  | "soft_sell_bio"
  | "info_loker";

export type CatatanContentMode = "exploit_80" | "explore_20";
export type CatatanCtaMode = "organic" | "soft_sell";
export type CatatanEvalPeriod = "daily" | "weekly" | "monthly";

export interface CatatanAutoConfig {
  id: number;
  account_provider: string;
  enabled: boolean;
  daily_post_limit: number;
  soft_sell_ratio: number;
  explore_ratio: number;
  bio_url: string;
  kpi_target_views: number;
  kpi_step_pct: number;
  kpi_level: number;
  winning_patterns_json: string[];
  avoid_patterns_json: string[];
  last_followers_count: number | null;
  ig_feed_enabled: boolean;
  ig_daily_limit: number;
  strategy_notes: string;
  last_evaluated_at: string | null;
  updated_at: string;
}

export interface GeneratedCatatanPost {
  pillar: CatatanPillar;
  contentMode: CatatanContentMode;
  ctaMode: CatatanCtaMode;
  hookPattern: string;
  topicTag: string;
  hypothesis: string;
  postFormat: "single" | "chain";
  messages: string[];
}

const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite",
];

const DEFAULT_BIO_URL =
  "https://nugrohoamdalportfolio.dpdns.org/bio/?utm_source=catatancompany&utm_medium=bio";

const ORGANIC_PILLARS: CatatanPillar[] = [
  "realita_kerja",
  "tips_karir_cv",
  "bocoran_hr",
  "realita_kerja",
  "leadership_tim",
];

// Bank Topik 40 ide terkurasi (32 B2C : 8 B2B ringan = 80% / 20%)
const TOPIC_BANK_40: Array<{ id: string; pillar: CatatanPillar; topic: string }> = [
  // realita_kerja (11)
  { id: "rk-01", pillar: "realita_kerja", topic: "Meeting 1 jam yang sebenarnya cukup lewat chat 3 baris" },
  { id: "rk-02", pillar: "realita_kerja", topic: "Tanda kamu bukan malas, tapi udah kehabisan energi karena kerjaan nggak jelas prioritasnya" },
  { id: "rk-03", pillar: "realita_kerja", topic: "Dilema dapat bos baik tapi gaji stagnan vs gaji besar tapi lingkungan bikin stres" },
  { id: "rk-04", pillar: "realita_kerja", topic: "Kenapa budaya 'fast response jam 9 malam' pelan-pelan bikin orang bagus resign diam-diam" },
  { id: "rk-05", pillar: "realita_kerja", topic: "Beda antara kerja keras yang dihargai dan kerja keras yang cuma nambah beban kerjaan" },
  { id: "rk-06", pillar: "realita_kerja", topic: "Momen paling canggung pas pindah kerja: ketemu mantan rekan atau atasan di tempat baru" },
  { id: "rk-07", pillar: "realita_kerja", topic: "Gaji naik tapi gaya hidup ikutan naik, ujung-ujungnya akhir bulan tetap mepet" },
  { id: "rk-08", pillar: "realita_kerja", topic: "Sinyal kalau kantor kamu sebenarnya lagi butuh orang baru tapi nggak mau nambah headcount" },
  { id: "rk-09", pillar: "realita_kerja", topic: "Kerja remote kelihatannya santai, padahal batas jam kerja sering hilang total" },
  { id: "rk-10", pillar: "realita_kerja", topic: "Kenapa karyawan yang paling pendiam kadang justru yang paling duluan kirim lamaran ke luar" },
  { id: "rk-11", pillar: "realita_kerja", topic: "Cara tetap waras waktu kerja bareng rekan yang hobi lempar tanggung jawab di grup" },
  // tips_karir_cv (11)
  { id: "tc-01", pillar: "tips_karir_cv", topic: "Ukuran file CV PDF ideal dan penamaan file yang rapi biar nggak dilewat rekruter" },
  { id: "tc-02", pillar: "tips_karir_cv", topic: "Cara nulis pengalaman organisasi atau freelance biar tetap kebaca relevan buat fresh graduate" },
  { id: "tc-03", pillar: "tips_karir_cv", topic: "Struktur 3 kalimat email lamaran yang bikin rekruter langsung klik attachment CV-mu" },
  { id: "tc-04", pillar: "tips_karir_cv", topic: "Cara jawab 'kenapa resign dari kantor sebelumnya?' tanpa terdengar menjelekkan tempat lama" },
  { id: "tc-05", pillar: "tips_karir_cv", topic: "Cara jawab pertanyaan 'kelebihan dan kekuranganmu apa?' biar nggak terdengar klise" },
  { id: "tc-06", pillar: "tips_karir_cv", topic: "Trik menyusun ulang bagian ringkasan profil di CV pakai kata kunci dari lowongan" },
  { id: "tc-07", pillar: "tips_karir_cv", topic: "Strategi pindah jalur karir lewat portofolio kecil 1 halaman daripada cuma nebar CV" },
  { id: "tc-08", pillar: "tips_karir_cv", topic: "Cara follow-up hasil interview lewat email/WA setelah 5 hari kerja tanpa terlihat maksa" },
  { id: "tc-09", pillar: "tips_karir_cv", topic: "Kesalahan LinkedIn paling sering: headline cuma 'Looking for opportunities' tanpa keahlian" },
  { id: "tc-10", pillar: "tips_karir_cv", topic: "Cara siapin 3 pertanyaan cerdas di akhir interview biar kamu kelihatan serius dan matang" },
  { id: "tc-11", pillar: "tips_karir_cv", topic: "Beda CV desain ramai vs CV simpel 1 kolom saat dibaca rekruter lewat HP" },
  // bocoran_hr (10)
  { id: "bh-01", pillar: "bocoran_hr", topic: "Hal pertama yang dilihat rekruter dalam 10 detik pertama saat membuka CV kandidat" },
  { id: "bh-02", pillar: "bocoran_hr", topic: "Kenapa kandidat yang jago teknis tetap bisa gagal di tahap interview user" },
  { id: "bh-03", pillar: "bocoran_hr", topic: "Cara wajar menanyakan range gaji saat dihubungi HR tanpa langsung dicoret" },
  { id: "bh-04", pillar: "bocoran_hr", topic: "Red flag kecil saat interview user yang sebenarnya nunjukin budaya tim kurang sehat" },
  { id: "bh-05", pillar: "bocoran_hr", topic: "Kenapa HR kadang nggak sempat kabari semua pelamar yang belum lolos tahap awal" },
  { id: "bh-06", pillar: "bocoran_hr", topic: "Perbedaan cara HR menilai job hopper yang naik peran vs yang cuma pindah tanpa arah" },
  { id: "bh-07", pillar: "bocoran_hr", topic: "Kenapa mengirim lamaran ke 5 posisi berbeda di 1 perusahaan yang sama justru bikin bingung HR" },
  { id: "bh-08", pillar: "bocoran_hr", topic: "Cara baca kalimat 'kami mencari kandidat yang tahan banting' di iklan lowongan kerja" },
  { id: "bh-09", pillar: "bocoran_hr", topic: "Kapan waktu paling realistis buat nego gaji naik saat baru dapat offering letter" },
  { id: "bh-10", pillar: "bocoran_hr", topic: "Kesalahan kandidat waktu reference check: nggak konfirmasi dulu ke mantan atasan" },
  // leadership_tim (8 — B2B ringan)
  { id: "lt-01", pillar: "leadership_tim", topic: "Atasan yang baik bukan yang paling jago ngerjain semua, tapi yang jelas ngasih ekspektasi" },
  { id: "lt-02", pillar: "leadership_tim", topic: "Kenapa feedback yang ditunda sampai evaluasi tahunan bikin tim makin bingung dan demotivasi" },
  { id: "lt-03", pillar: "leadership_tim", topic: "Beda leader yang delegasi tugas vs leader yang cuma lempar kerjaan tanpa konteks" },
  { id: "lt-04", pillar: "leadership_tim", topic: "Kenapa 1-on-1 singkat 15 menit rutin lebih efektif daripada rapat tim besar 2 jam" },
  { id: "lt-05", pillar: "leadership_tim", topic: "Tanda paling jelas sebuah tim butuh perbaikan komunikasi, bukan nambah jam lembur" },
  { id: "lt-06", pillar: "leadership_tim", topic: "Cara menegur anggota tim yang performanya turun tanpa menjatuhkan harga dirinya di depan umum" },
  { id: "lt-07", pillar: "leadership_tim", topic: "Kenapa promosi orang paling jago teknis jadi manager sering gagal kalau nggak dibekali skill people" },
  { id: "lt-08", pillar: "leadership_tim", topic: "Kebiasaan simpel di 5 menit awal rapat yang bikin diskusi tim lebih fokus dan cepat kelar" },
  // Hidden Traps & Akar Rumput Indonesia (adopsi riset 6 Pain Points Ahwy)
  { id: "rk-12", pillar: "realita_kerja", topic: "Dipaksa resign 'baik-baik' supaya perusahaan nggak bayar pesangon saat ada efisiensi" },
  { id: "rk-13", pillar: "realita_kerja", topic: "Reimbursement kantor telat berminggu-minggu: kenapa karyawan sering disuruh nalangin dulu" },
  { id: "rk-14", pillar: "realita_kerja", topic: "Gaji di bawah UMR/UMP tapi deskripsi kerja minta skill 3 posisi sekaligus" },
  { id: "rk-15", pillar: "realita_kerja", topic: "Realita ordal vs merit di kantor: kapan relasi itu membantu dan kapan mulai merusak tim" },
  { id: "rk-16", pillar: "realita_kerja", topic: "Kontrak PKWT diperpanjang terus tanpa kejelasan status tetap dan rencana karier" },
  { id: "tc-12", pillar: "tips_karir_cv", topic: "Information overload: kebanyakan tips CV dari influencer yang saling bertabrakan bikin pelamar makin bingung" },
  { id: "tc-13", pillar: "tips_karir_cv", topic: "Biaya tersembunyi cari kerja: ongkos interview onsite berkali-kali yang ujung-ujungnya di-ghosting" },
  { id: "tc-14", pillar: "tips_karir_cv", topic: "Framework 3 langkah nego gaji tanpa jatuh ke jebakan angka pertama yang terlalu rendah" },
  { id: "bh-11", pillar: "bocoran_hr", topic: "Jebakan slip gaji (salary history anchor trap): kenapa HR minta payslip dan cara merespons dengan tenang" },
  { id: "bh-12", pillar: "bocoran_hr", topic: "Jebakan ekspektasi gaji terlalu rendah vs terlalu tinggi di mata hiring manager dan budget tim" },
  { id: "bh-13", pillar: "bocoran_hr", topic: "Kenapa proses interview sudah sampai tahap akhir tapi tiba-tiba freeze atau ghosting tanpa kabar" },
  { id: "lt-09", pillar: "leadership_tim", topic: "Kesalahan manajemen yang bikin kandidat bagus kabur saat interview user padahal gaji sudah cocok" },
];

// Strategy Stack 6 Dimensi Pain Points (adopsi kerangka riset terpisah Ahwy)
const PAIN_POINT_STRATEGY_STACK = `
STRATEGY STACK 6 PAIN POINTS (HR & JOBSEEKER INDONESIA):
1. Physical: lelah commute/interview onsite berulang, tenaga HR tersita menyaring CV tidak relevan.
2. Emotional/Mental: cemas nunggu kabar interview, takut ditolak, overthinking saat di-ghosting, tekanan politik kantor.
3. Financial: gaji di bawah UMR/UMP, gaji stagnan vs biaya hidup, nalangin reimbursement, ongkos melamar kerja.
4. Social/Community: gengsi nama kantor, tekanan keluarga/teman, takut dicap gagal saat lama menganggur atau pindah kerja.
5. Information Overload: bingung karena tips CV/LinkedIn dari berbagai influencer saling bertabrakan.
6. Aspiration: kepastian proses transparan, dihargai sesuai kontribusi, dan karier yang tumbuh sehat.
`.trim();

// Rotasi 3 sudut pandang anti-bias (60% kandidat, 20% sistem_jebakan, 20% hr)
const PERSPECTIVE_ROTATION: Array<{
  key: "kandidat" | "hr" | "sistem_jebakan";
  label: string;
  brief: string;
}> = [
  {
    key: "kandidat",
    label: "Sisi Kandidat/Karyawan",
    brief: "Tulis dari kacamata realita pelamar atau karyawan yang sedang merasakan langsung masalahnya.",
  },
  {
    key: "kandidat",
    label: "Sisi Kandidat/Karyawan",
    brief: "Angkat pengalaman nyata pekerja harian dengan emosi wajar dan sudut solusi praktis.",
  },
  {
    key: "sistem_jebakan",
    label: "Sistem & Jebakan Tersembunyi",
    brief: "Bongkar ketimpangan aturan/kebiasaan pasar kerja (asymmetric trap) dengan objektif tanpa menyalahkan satu pihak secara membabi buta.",
  },
  {
    key: "hr",
    label: "Sisi HR/Hiring Manager",
    brief: "Balik sudut pandang ke kacamata HR atau manager yang kewalahan/menghadapi dilema nyata, supaya akun tetap adil dan kredibel.",
  },
  {
    key: "kandidat",
    label: "Sisi Kandidat/Karyawan",
    brief: "Fokus ke keputusan praktis atau jebakan kecil yang sering nggak disadari pekerja.",
  },
];

// 3 Arketipe Struktur yang lolos ke luar jaringan pengikut (rotasi % 3, ortogonal dgn POV % 5 -> 15 kombinasi unik)
const ARCHETYPE_ROTATION: Array<{
  key: "monograf_referensi" | "opini_tajam" | "bukti_primer";
  label: string;
  brief: string;
}> = [
  {
    key: "monograf_referensi",
    label: "Framework / Referensi Layak Simpan",
    brief: "Susun sebagai panduan singkat/kerangka berpikir padat yang bikin pembaca berpikir 'perlu disimpan biar nggak hilang'. Hindari tips umum daur ulang.",
  },
  {
    key: "opini_tajam",
    label: "Opini Tajam (Gesekan Produktif)",
    brief: "Ambil sikap jelas yang menyerang asumsi/kebiasaan industri yang keliru (BUKAN menyerang orang/profesi secara pribadi), agar mengundang quote dan diskusi bermutu.",
  },
  {
    key: "bukti_primer",
    label: "Observasi Nyata / Studi Kasus Lapangan",
    brief: "Angkat situasi spesifik dari pengalaman nyata di balik proses rekrutmen/kantor (tanpa mengarang statistik atau testimoni palsu) agar kuat dibagikan lewat DM/grup chat.",
  },
];

// Variasi self-reply Career Coach AI (anti-banned: jangan pernah mengulang kalimat link identik!)
const JOB_DROP_REPLY_VARIANTS = [
  "Kalau mau rapihin CV atau simulasi interview dulu sebelum kirim, cek Career Coach AI di https://careerclarity-app.vercel.app/",
  "Sebelum apply, sempatin review kecocokan CV sama posisi ini pakai Career Coach AI: https://careerclarity-app.vercel.app/",
  "Buat yang masih bingung cara jual pengalaman di CV buat posisi ini, bisa latihan lewat https://careerclarity-app.vercel.app/",
  "Mau siapin jawaban interview yang lebih terstruktur sebelum dipanggil HR? Cek alatnya di https://careerclarity-app.vercel.app/",
  "Kalau lagi kejar target lolos screening awal, rapihin ringkasan CV-mu dulu di https://careerclarity-app.vercel.app/",
  "Butuh teman simulasi interview sebelum hari H? Bisa langsung coba Career Coach AI lewat https://careerclarity-app.vercel.app/",
];

const SOFT_SELL_REPLY_VARIANTS = [
  "Kalau butuh alat praktis buat cek CV dan latihan interview, akses Career Coach AI di https://careerclarity-app.vercel.app/",
  "Buat yang lagi nyiapin lamaran atau nego gaji minggu ini, ada panduan plus simulasi di https://careerclarity-app.vercel.app/",
  "Kalau mau rapihin arah karier tanpa nebak-nebak sendiri, bisa coba Career Coach AI lewat https://careerclarity-app.vercel.app/",
  "Info lengkap tools karier dan program kita ada di https://careerclarity-app.vercel.app/ (khusus buat yang lagi butuh aja).",
  "Kalau kamu lagi mentok di tahap screening CV atau interview user, langsung cek https://careerclarity-app.vercel.app/",
];

const SENSITIVE_COMMENT_REGEX =
  /(harga|biaya|tarif|bayar|budget|coaching|training|in[- ]?house|hukum|\buu\b|phk|pesangon|gugat|somasi|disnaker|selingkuh|affair|pelecehan|kasus|\bdm\b|\bwa\b|whatsapp|hubungi|kontak|penipuan|scam|bodong|goblok|tolol|bego)/i;

const PILLAR_BRIEFS: Record<CatatanPillar, string> = {
  realita_kerja:
    "Observasi jujur & relatable tentang realita kantor di Indonesia: meeting nggak penting, ekspektasi kerja, gaji vs beban kerja, burnout, rekan kerja toxic/sehat, atau dilema resign.",
  tips_karir_cv:
    "Tips praktis langsung pakai buat jobseeker & karyawan: cara bikin CV kebaca rekruter, cara jawab interview user, strategi pindah jalur/industri, atau komunikasi kerja biar cepat naik level.",
  bocoran_hr:
    "Sudut pandang orang dalam HR / rekruter: kenapa kandidat bagus gagal di tahap awal, red flag di CV/interview, apa yang sebenarnya dicari hiring manager, atau cara nego gaji yang wajar.",
  leadership_tim:
    "Dinamika tim, komunikasi atasan-bawahan, manajemen konflik, dan leadership ringan (jembatan natural ke kredibilitas coaching & in-house training tanpa terasa jualan).",
  soft_sell_bio:
    "Edukasi singkat bernilai tinggi dulu, lalu sisipkan ajakan halus tanpa tekanan ke ekosistem Talent Up: saat menyebut Career Coach AI, WAJIB sertakan link langsung https://careerclarity-app.vercel.app/ (jangan cuma sebut nama produk saja agar tidak nyasar ke produk lain), atau link bio untuk komunitas/training tim.",
  info_loker:
    "Siklus Info Loker Valid 2 hari: Day 1 teaser 1 loker unggulan (remote/onsite & industri saja, tanpa link), Day 2 drop loker resmi yang sudah di-re-verify + 1 baris halus ke https://careerclarity-app.vercel.app/.",
};

const PILLAR_DEFAULT_TOPIC_TAGS: Record<CatatanPillar, string[]> = {
  realita_kerja: ["Dunia Kerja", "Kehidupan Kantor", "Karir Indonesia"],
  tips_karir_cv: ["Tips Kerja", "Interview Kerja", "CV dan Lamaran", "Karir"],
  bocoran_hr: ["HR Indonesia", "Rekrutmen", "Dunia Kerja"],
  leadership_tim: ["Leadership", "Manajemen Tim", "Dunia Kerja"],
  soft_sell_bio: ["Karir", "Tips Kerja", "Pengembangan Diri"],
  info_loker: ["Lowongan Kerja", "Info Loker", "Karir"],
};

const HOOK_PATTERNS = [
  "Direct Warning",
  "Realita Kantor",
  "Pertanyaan Tajam",
  "Kontras Ekspektasi vs Fakta",
  "Checklist Cepat",
  "Cerita Singkat 1 Situasi",
  "Salmon Effect (Kontra-Arus)",
  "Curiosity Trigger (Underrated/Overrated)",
];

/**
 * Pisahkan URL apa pun dari root post (messages[0]) ke self-reply (messages[1])
 * agar algoritma Threads tidak menahan jangkauan organik (riset HeVGYmh_hfU & Num-GMBcrtg).
 */
export function enforceReplyOnlyLinks(messages: string[]): string[] {
  if (messages.length === 0) return messages;
  const root = messages[0];
  if (!/https?:\/\//i.test(root)) return messages;

  const lines = root.split("\n");
  const movedLines = lines.map((line) => line.trim()).filter((line) => /https?:\/\//i.test(line));
  const cleanedRoot = lines
    .filter((line) => !/https?:\/\//i.test(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (cleanedRoot.length === 0) return messages;

  const rest = messages.slice(1);
  const movedBlock = movedLines.join("\n");
  if (rest.length === 0) {
    return [cleanedRoot, movedBlock];
  }
  const mergedFirstReply = [movedBlock, rest[0]].filter(Boolean).join("\n\n");
  return [cleanedRoot, mergedFirstReply, ...rest.slice(1)];
}

/**
 * Gabungkan sinyal pertumbuhan & pertanyaan audiens otomatis TANPA menimpa catatan manual pemilik!
 */
export function mergeStrategyNotes(
  existingRaw: string | null | undefined,
  updates: { growthNote?: string | null; audienceQuestions?: string[] | null }
): string {
  const base = String(existingRaw || "")
    .split(/\n{2,}\[AUTO (?:GROWTH SIGNAL|AUDIENCE QUESTIONS)\]/)[0]
    .trim();

  const existingAudienceBlock = String(existingRaw || "").match(
    /\[AUTO AUDIENCE QUESTIONS\]\n([\s\S]*?)(?:\n{2,}\[AUTO |$)/
  )?.[1]?.trim();

  const parts: string[] = [];
  if (base) parts.push(base);
  if (updates.growthNote?.trim()) {
    parts.push(`[AUTO GROWTH SIGNAL]\n${updates.growthNote.trim()}`);
  }
  const audText =
    updates.audienceQuestions && updates.audienceQuestions.length > 0
      ? updates.audienceQuestions.map((q) => `- ${q}`).join("\n")
      : existingAudienceBlock;
  if (audText) {
    parts.push(`[AUTO AUDIENCE QUESTIONS]\n${audText}`);
  }
  return parts.join("\n\n").slice(0, 1800);
}

function safeUnicode(input: string): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = input as any;
  if (typeof s.toWellFormed === "function") {
    return s.toWellFormed();
  }
  return input.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

const THREADS_SLOP_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'kata baku "tidak" (pakai nggak/ga/gak)', re: /\btidak\b/i },
  { label: 'kata baku "pekerjaan" (pakai kerjaan)', re: /\bpekerjaan\b/i },
  { label: 'kata baku "setiap" (pakai tiap)', re: /\bsetiap\b/i },
  { label: 'kata kaku "saja" (pakai aja)', re: /\bsaja\b/i },
  { label: 'kata esai "demi" / "sehingga" / "melainkan" / "menggunakan"', re: /\b(sehingga|melainkan|menggunakan|hal tersebut|oleh karena itu)\b/i },
  { label: 'hiperbola AI ("paling nyata", "pura-pura pingsan", "fakta pahit", "realita pahit")', re: /(paling nyata|pura[- ]?pura pingsan|fakta pahit|realita pahit|ujian mental paling|kunci utamanya)/i },
  { label: 'penutup template AI ("juga tidak", "bagaimana menurutmu", "apa pendapatmu")', re: /(juga tidak\??|bagaimana menurutmu|apa pendapatmu|apakah kamu pernah)\s*$/i },
  { label: 'kata ulang tanpa tanda hubung ("pura pura", "tiba tiba", dll.)', re: /\b(pura pura|tiba tiba|diam diam|pelan pelan|buru buru|rata rata|lama lama|hati hati|masing masing|sehari hari|lihat lihat|jalan jalan|tanya tanya)\b/i },
];

export function detectThreadsAiSlop(messages: string[]): string[] {
  const joined = messages.join("\n\n");
  const issues: string[] = [];
  for (const p of THREADS_SLOP_PATTERNS) {
    if (p.re.test(joined)) issues.push(p.label);
  }
  const hasKalian = /\bkalian\b/i.test(joined);
  const hasKamu = /\bkamu\b/i.test(joined);
  if (hasKalian && hasKamu) {
    issues.push('campur sapaan "kalian" dan "kamu" dalam 1 post');
  }
  // Cek baris hook pertama tidak kepanjangan (> 16 kata)
  const firstPara = (messages[0] || "").split(/\n+/)[0]?.trim() || "";
  const firstWords = firstPara.split(/\s+/).filter(Boolean).length;
  if (firstWords > 16) {
    issues.push(`hook baris 1 kepanjangan (${firstWords} kata, ideal maks 14 kata)`);
  }
  // Cek kalimat tanya terakhir punya tanda "?"
  const lastMsg = (messages[messages.length - 1] || "").trim();
  const lastLine = lastMsg.split(/\n+/).pop()?.trim() || "";
  if (/^(pernah|kalian|kamu|gimana|kenapa|lebih pilih|mending)\b/i.test(lastLine) && !/[?]$/.test(lastLine) && !/https?:\/\//i.test(lastLine)) {
    issues.push('kalimat tanya penutup tanpa tanda "?"');
  }
  return issues;
}

const REDUPLICATION_FIXES: Array<[RegExp, string]> = [
  [/\bpura pura\b/gi, "pura-pura"],
  [/\btiba tiba\b/gi, "tiba-tiba"],
  [/\bdiam diam\b/gi, "diam-diam"],
  [/\bpelan pelan\b/gi, "pelan-pelan"],
  [/\bburu buru\b/gi, "buru-buru"],
  [/\brata rata\b/gi, "rata-rata"],
  [/\blama lama\b/gi, "lama-lama"],
  [/\bhati hati\b/gi, "hati-hati"],
  [/\bmasing masing\b/gi, "masing-masing"],
  [/\bsehari hari\b/gi, "sehari-hari"],
  [/\blihat lihatan\b/gi, "lihat-lihatan"],
  [/\btanya tanya\b/gi, "tanya-tanya"],
];

function sanitizePostText(raw: string, maxChars = 480): string {
  let cleaned = safeUnicode(raw)
    .replace(/\u2014|\u2013/g, ",")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/\b(komen|komentar|share|bagikan)\b/gi, (m) =>
      m.toLowerCase() === "share" || m.toLowerCase() === "bagikan" ? "kirim" : "tulis"
    );
  for (const [re, rep] of REDUPLICATION_FIXES) {
    cleaned = cleaned.replace(re, rep);
  }
  cleaned = cleaned.trim();
  const chars = Array.from(cleaned);
  if (chars.length <= maxChars) return cleaned;
  return `${chars.slice(0, maxChars - 1).join("").trim()}…`;
}

export async function getCatatanAutoConfig(): Promise<CatatanAutoConfig> {
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from("threads_auto_config")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  if (!data) {
    return {
      id: 1,
      account_provider: "threads_catatancompany",
      enabled: false,
      daily_post_limit: 5,
      soft_sell_ratio: 0.2,
      explore_ratio: 0.2,
      bio_url: DEFAULT_BIO_URL,
      kpi_target_views: 700,
      kpi_step_pct: 10,
      kpi_level: 1,
      winning_patterns_json: [],
      avoid_patterns_json: [],
      last_followers_count: null,
      ig_feed_enabled: false,
      ig_daily_limit: 2,
      strategy_notes: "",
      last_evaluated_at: null,
      updated_at: new Date().toISOString(),
    };
  }

  return {
    ...(data as CatatanAutoConfig),
    winning_patterns_json: Array.isArray(data.winning_patterns_json)
      ? (data.winning_patterns_json as string[])
      : [],
    avoid_patterns_json: Array.isArray(data.avoid_patterns_json)
      ? (data.avoid_patterns_json as string[])
      : [],
    last_followers_count:
      typeof data.last_followers_count === "number" ? data.last_followers_count : null,
    ig_feed_enabled: Boolean(data.ig_feed_enabled ?? false),
    ig_daily_limit: Number(data.ig_daily_limit ?? 2),
    soft_sell_ratio: Number(data.soft_sell_ratio ?? 0.2),
    explore_ratio: Number(data.explore_ratio ?? 0.2),
  };
}

async function callGeminiJson<T>(prompt: string): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diisi di .env / Vercel.");
  }

  let lastError = "Gemini gagal merespons.";
  for (const model of FALLBACK_GEMINI_MODELS) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
      apiKey
    )}`;
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.85,
            responseMimeType: "application/json",
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        lastError = json.error?.message || `${model}: HTTP ${res.status}`;
        continue;
      }
      const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!rawText) {
        lastError = `${model}: respons kosong`;
        continue;
      }
      return JSON.parse(rawText) as T;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }
  throw new Error(lastError);
}

export async function sendTelegramReport(text: string): Promise<{ sent: boolean; error?: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    return { sent: false };
  }
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: safeUnicode(text).slice(0, 4000),
        disable_web_page_preview: true,
      }),
    });
    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { description?: string };
      return { sent: false, error: errJson.description || res.statusText };
    }
    return { sent: true };
  } catch (err) {
    return { sent: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function computeCatatanRotation(
  config: Pick<CatatanAutoConfig, "explore_ratio" | "soft_sell_ratio" | "winning_patterns_json">,
  sequenceIndex: number
): {
  pillar: CatatanPillar;
  contentMode: CatatanContentMode;
  ctaMode: CatatanCtaMode;
  isSoftSell: boolean;
  isExplore: boolean;
  organicIndex: number;
} {
  // Pisahkan offset soft_sell_bio, explore_20, dan leadership_tim agar tidak saling menimpa:
  // Contoh rasio 0.2 (every = 5): explore -> index 1, soft_sell -> index 2,
  // sedangkan organicIndex hanya menghitung slot non-soft-sell sehingga leadership_tim (idx 4) selalu kebagian.
  const sellEvery =
    config.soft_sell_ratio <= 0 ? 0 : Math.max(1, Math.round(1 / config.soft_sell_ratio));
  const sellOffset = sellEvery > 2 ? 2 : 0;
  const isSoftSell =
    config.soft_sell_ratio >= 1
      ? true
      : sellEvery > 0 && sequenceIndex % sellEvery === sellOffset;

  const exploreEvery =
    config.explore_ratio <= 0 ? 0 : Math.max(1, Math.round(1 / config.explore_ratio));
  let exploreOffset = exploreEvery > 1 ? 1 : 0;
  if (sellEvery > 1 && exploreEvery === sellEvery && exploreOffset === sellOffset) {
    exploreOffset = (exploreOffset + 1) % exploreEvery;
  }
  const isExplore =
    config.winning_patterns_json.length === 0
      ? true
      : exploreEvery > 0 && sequenceIndex % exploreEvery === exploreOffset;

  let organicIndex = 0;
  if (!isSoftSell && sellEvery > 0 && config.soft_sell_ratio < 1) {
    for (let i = 0; i < sequenceIndex; i++) {
      if (i % sellEvery !== sellOffset) organicIndex++;
    }
  } else {
    organicIndex = sequenceIndex;
  }

  const pillar: CatatanPillar = isSoftSell
    ? "soft_sell_bio"
    : ORGANIC_PILLARS[organicIndex % ORGANIC_PILLARS.length];

  return {
    pillar,
    contentMode: isExplore ? "explore_20" : "exploit_80",
    ctaMode: isSoftSell ? "soft_sell" : "organic",
    isSoftSell,
    isExplore,
    organicIndex,
  };
}

const JOB_TEASER_HOOKS: Array<(work: string, industry: string) => string> = [
  (w, ind) => `1 loker ${w} di industri ${ind} ini underrated dan masih nerima pelamar Indonesia.`,
  (w, ind) => `Jarang banget posisi ${w} di industri ${ind} buka aktif minggu ini.`,
  (w, ind) => `Kalau lagi ngincar kerja ${w} di ${ind}, ada 1 lowongan valid yang layak dicek besok.`,
  (w, ind) => `Bukan loker abal-abal: 1 posisi ${w} di industri ${ind} baru lolos verifikasi aktif hari ini.`,
  (w, ind) => `Satu peluang ${w} di industri ${ind} masih sepi dibahas, padahal pintunya terbuka buat Indonesia.`,
];

export function buildJobTeaserMessages(
  job: Pick<JobQueueRow, "work_mode" | "industry" | "seniority"> & { id?: string }
): { topicTag: string; messages: string[] } {
  const workLabel =
    job.work_mode === "remote" ? "remote" : job.work_mode === "hybrid" ? "hybrid" : "onsite";
  const seniorityLabel = (job.seniority || "entry-level sampai berpengalaman").toLowerCase();
  const seedStr = `${job.id || ""}|${job.industry}|${new Date().toISOString().slice(0, 10)}`;
  let hash = 0;
  for (let i = 0; i < seedStr.length; i++) hash = (hash * 31 + seedStr.charCodeAt(i)) >>> 0;
  const hook = JOB_TEASER_HOOKS[hash % JOB_TEASER_HOOKS.length](workLabel, job.industry);

  const text = sanitizePostText(
    [
      hook,
      `Level yang dicari: ${seniorityLabel}. Sudah lolos cek aktif dan bukan lowongan berbayar.`,
      `Detail plus link resminya tayang besok jam 17:30 WIB.`,
      `Lagi lebih butuh info loker remote atau onsite di kota kalian sekarang?`,
    ].join("\n\n"),
    470
  );
  return {
    topicTag: "Lowongan Kerja",
    messages: [text],
  };
}

export function buildJobDropMessages(
  job: Pick<
    JobQueueRow,
    | "title"
    | "company"
    | "industry"
    | "location"
    | "work_mode"
    | "apply_method"
    | "apply_url"
    | "apply_email"
    | "email_subject"
  > & {
    salary_text?: string | null;
    summary?: string | null;
  },
  opts?: { replacedPrimary?: boolean }
): { topicTag: string; messages: string[] } {
  const workLabel =
    job.work_mode === "remote" ? "remote" : job.work_mode === "hybrid" ? "hybrid" : "onsite";
  const isWhatsappUrl =
    job.apply_method !== "email" && /^https:\/\/wa\.me\/\d{8,15}/i.test(String(job.apply_url || ""));
  const header = opts?.replacedPrimary
    ? `Loker kemarin keburu tutup saat dicek ulang, jadi langsung diganti loker aktif lain di industri ${job.industry}.`
    : `Info loker ${workLabel} di industri ${job.industry} yang kemarin disebut sudah siap.`;

  // Root post 100% BEBAS URL agar algoritma Threads tidak menahan jangkauan!
  const rootDetailLines = [
    `Posisi: ${job.title}`,
    `Perusahaan: ${job.company}`,
    `Lokasi: ${job.location} (${workLabel})`,
    ...(job.salary_text?.trim() ? [`Gaji: ${job.salary_text.trim()}`] : []),
    ...(job.summary?.trim() ? [`Info: ${job.summary.trim()}`] : []),
    ...(job.apply_method === "email"
      ? [
          `Email lamaran: ${job.apply_email || ""}`,
          `Subjek email: ${job.email_subject || `Lamaran - ${job.title}`}`,
        ]
      : [
          isWhatsappUrl
            ? `Kontak WhatsApp rekruter aku taruh di balasan tepat di bawah post ini.`
            : `Link apply resmi aku taruh di balasan tepat di bawah post ini.`,
        ]),
  ].join("\n");

  const replyParts: string[] = [];
  if (job.apply_method !== "email" && job.apply_url) {
    if (isWhatsappUrl) {
      const waDigits = job.apply_url.match(/wa\.me\/(\d{8,15})/i)?.[1] || "";
      replyParts.push(
        `Kirim CV via WhatsApp${waDigits ? ` (+${waDigits})` : ""}:\n${job.apply_url}\nPastikan tetap cek nama perusahaan & kontrak kerja sebelum kirim data sensitif.`
      );
    } else {
      replyParts.push(`Link apply resmi:\n${job.apply_url}`);
    }
  }
  const variantSeed = `${job.company}|${job.title}|${new Date().toISOString().slice(0, 10)}`;
  let vHash = 0;
  for (let i = 0; i < variantSeed.length; i++) vHash = (vHash * 31 + variantSeed.charCodeAt(i)) >>> 0;
  replyParts.push(JOB_DROP_REPLY_VARIANTS[vHash % JOB_DROP_REPLY_VARIANTS.length]);

  return {
    topicTag: "Info Loker",
    messages: enforceReplyOnlyLinks([
      sanitizePostText([header, rootDetailLines].join("\n\n"), 480),
      sanitizePostText(replyParts.join("\n\n"), 480),
    ]),
  };
}

const TOPIC_STOPWORDS = new Set([
  "yang", "buat", "cara", "dari", "atau", "bisa", "jadi", "sama", "paling", "tapi",
  "kalau", "biar", "lebih", "cuma", "tetap", "tidak", "nggak", "gak", "karena", "dengan",
  "untuk", "dalam", "pada", "saat", "waktu", "bukan", "sering", "lagi", "udah", "masih",
  "punya", "orang", "kerja", "kantor", "karyawan", "teman", "jangan", "bikin", "sebenarnya",
  "biasanya", "padahal", "sampai", "tanpa", "lewat", "beda", "tanda", "momen", "kecil",
  "besar", "baru", "lama", "pertama", "akhir", "awal", "kenapa", "kapan", "mana", "apa",
  "kamu", "kalian", "kita", "mereka", "akan", "harus", "sangat", "banget", "saja", "aja",
  "terus", "bahkan", "langsung", "juga", "tentang", "antara", "supaya", "agar", "malah",
  "sambil", "semua", "setiap", "tiap", "satu", "dua", "tiga", "lima", "bukan", "cuma",
  "diri", "sendiri", "lain", "bisa", "mau", "suka", "ikut", "lihat", "kasih", "pakai",
  "masuk", "keluar", "bawah", "depan", "belakang", "dekat", "jauh", "baik", "buruk", "jelas",
]);

const SHORT_TOPIC_TOKENS = new Set(["cv", "hr", "wa", "dm", "mb", "pdf", "ats", "kpi", "ok", "ai"]);

function stemTopicToken(raw: string): string {
  let t = raw.toLowerCase().trim();
  if (t.length <= 4) return t;
  t = t.replace(/^(pen|pem|peng|per|men|mem|meng|ber|ter|di|ke|pe)/, "");
  t = t.replace(/(kannya|nya|kan|lah|an|in)$/, "");
  return t.length >= 3 ? t : raw.toLowerCase().trim();
}

function extractTopicTokens(text: string): Set<string> {
  const out = new Set<string>();
  const words = text.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  for (const w of words) {
    if (TOPIC_STOPWORDS.has(w)) continue;
    if (SHORT_TOPIC_TOKENS.has(w)) {
      out.add(w);
      continue;
    }
    if (w.length < 4 || /^\d+$/.test(w)) continue;
    out.add(stemTopicToken(w));
  }
  return out;
}

function computeMaxTopicOverlap(topic: string, posts: Array<{ root_text: string }>): {
  maxHits: number;
  maxRatio: number;
} {
  const topicTokens = extractTopicTokens(topic);
  if (topicTokens.size === 0) return { maxHits: 0, maxRatio: 0 };
  let maxHits = 0;
  let maxRatio = 0;
  for (const p of posts) {
    const postTokens = extractTopicTokens(p.root_text);
    let hits = 0;
    for (const tok of topicTokens) {
      if (postTokens.has(tok)) hits += 1;
    }
    if (hits > maxHits) {
      maxHits = hits;
      maxRatio = hits / topicTokens.size;
    }
  }
  return { maxHits, maxRatio };
}

function selectFreshTopic(
  pillar: CatatanPillar,
  recentPosts: Array<{ root_text: string }>,
  sequenceIndex: number
): { id: string; pillar: CatatanPillar; topic: string } {
  const pillarPool = TOPIC_BANK_40.filter((t) =>
    pillar === "soft_sell_bio" ? true : t.pillar === pillar
  );
  if (pillarPool.length === 0) return TOPIC_BANK_40[0];

  const scored = pillarPool.map((item) => {
    const { maxHits, maxRatio } = computeMaxTopicOverlap(item.topic, recentPosts);
    const isUsed = maxHits >= 3 || (maxHits >= 2 && maxRatio >= 0.35);
    return { item, maxHits, maxRatio, isUsed };
  });

  const unused = scored.filter((s) => !s.isUsed);
  if (unused.length > 0) {
    return unused[sequenceIndex % unused.length].item;
  }

  // Jika semua topik pilar sudah pernah dipakai dalam 30 post terakhir, pilih yang paling sedikit tumpang tindih
  scored.sort((a, b) => a.maxHits - b.maxHits || a.maxRatio - b.maxRatio);
  const lowestHits = scored[0].maxHits;
  const tied = scored.filter((s) => s.maxHits === lowestHits);
  return tied[sequenceIndex % tied.length].item;
}

export function findMostSimilarRecentPost(
  draftText: string,
  recentPosts: Array<{ root_text: string }>
): { tooSimilar: boolean; similarity: number; sharedTokens: number; matchedPreview: string } {
  const draftTokens = extractTopicTokens(draftText);
  if (draftTokens.size === 0) {
    return { tooSimilar: false, similarity: 0, sharedTokens: 0, matchedPreview: "" };
  }
  let bestSim = 0;
  let bestShared = 0;
  let bestPreview = "";
  for (const p of recentPosts) {
    const postTokens = extractTopicTokens(p.root_text);
    if (postTokens.size === 0) continue;
    let shared = 0;
    for (const tok of draftTokens) {
      if (postTokens.has(tok)) shared += 1;
    }
    const union = draftTokens.size + postTokens.size - shared;
    const jaccard = union > 0 ? shared / union : 0;
    if (jaccard > bestSim || (jaccard === bestSim && shared > bestShared)) {
      bestSim = jaccard;
      bestShared = shared;
      bestPreview = p.root_text.replace(/\s+/g, " ").slice(0, 110);
    }
  }
  const tooSimilar = bestSim >= 0.48 || (bestSim >= 0.38 && bestShared >= 6);
  return {
    tooSimilar,
    similarity: Number(bestSim.toFixed(2)),
    sharedTokens: bestShared,
    matchedPreview: bestPreview,
  };
}

export async function generateCatatanCompanyPost(
  config: CatatanAutoConfig,
  recentPosts: Array<{ root_text: string; pillar: string; hook_pattern: string | null; is_winner: boolean }>,
  sequenceIndex = 0
): Promise<GeneratedCatatanPost> {
  const todayCount = recentPosts.length;
  const { pillar, contentMode, ctaMode } = computeCatatanRotation(config, sequenceIndex);
  const perspective = PERSPECTIVE_ROTATION[sequenceIndex % PERSPECTIVE_ROTATION.length];
  const archetype = ARCHETYPE_ROTATION[sequenceIndex % ARCHETYPE_ROTATION.length];
  const softSellReplySample =
    SOFT_SELL_REPLY_VARIANTS[sequenceIndex % SOFT_SELL_REPLY_VARIANTS.length];
  const hasWinnerForMultiply = contentMode === "exploit_80" && recentPosts.some((p) => p.is_winner);

  // Pilih topik dari Bank Topik (deteksi overlap per-post dengan stemming ringan, tanpa migrasi SQL)
  const selectedTopic = selectFreshTopic(pillar, recentPosts, sequenceIndex);

  const recentHooksBlock = recentPosts
    .slice(0, 20)
    .map((p, idx) => `${idx + 1}. [${p.pillar}] ${p.root_text.replace(/\s+/g, " ").slice(0, 120)}`)
    .join("\n");

  const winnersBlock = recentPosts
    .filter((p) => p.is_winner)
    .slice(0, 4)
    .map((p, idx) => `${idx + 1}. (${p.hook_pattern || "pola"}) ${p.root_text.replace(/\s+/g, " ").slice(0, 200)}`)
    .join("\n");

  const prompt = `
Kamu adalah pengelola akun Threads @catatancompany ("Catatan Company | HR & Karir"), bagian dari ekosistem Talent Up.
Audiens: jobseeker, karyawan Millennial & Gen Z Indonesia, sekaligus HR/manager yang sesekali membaca.

TUGAS: Tulis 1 post Threads siap publish (format "single" 1 pesan tajam ATAU "chain" 2-5 pesan pendek bersambung jika pakai framework/bedah kasus dalam).

MODE EKSPERIMEN: ${contentMode === "exploit_80" ? (hasWinnerForMultiply ? "EXPLOIT 80% — MULTIPLY x10: ambil core pain/emosi dari post pemenang, lalu PUTAR sudut pandang/audiens ke perspektif baru di bawah. HARAM mengulang kalimat atau hook yang mirip (risiko spam/banned!)." : "EXPLOIT 80% — tiru gaya & pola hook yang terbukti menang, tapi pakai topik & kalimat baru.") : "EXPLORE 20% — ubah SATU variabel saja (misal hook baru, format chain framework vs single, atau sudut pandang baru) dan tulis hipotesis singkatnya."}
PILAR KONTEN: ${pillar}
PERSPEKTIF WAJIB (ANTI-BIAS): ${perspective.label} — ${perspective.brief}
ARKETIPE STRUKTUR: ${archetype.label} — ${archetype.brief}
TOPIK TERPILIH: ${selectedTopic.topic}
ARAHAN PILAR: ${PILLAR_BRIEFS[pillar]}
MODE CTA: ${ctaMode === "soft_sell" ? `SOFT SELL PASTOR (Problem -> Amplify -> Story/Solution -> Transformation -> Offer ringan -> Response) — TULIS messages[0] 100% BEBAS LINK! Lalu taruh ajakan santai + link langsung https://careerclarity-app.vercel.app/ (atau link bio ${config.bio_url} untuk komunitas/training tim) KHUSUS di messages[1] (self-reply pertama). WAJIB parafrase natural agar tidak identik dengan post sebelumnya (contoh nada: "${softSellReplySample}"). JANGAN pakai bahasa iklan kaku.` : "ORGANIC — tanpa jualan, tanpa link. Tutup dengan pertanyaan realita/pengalaman alami yang membuka ruang diskusi sehat (pro vs kontra sopan)."}

${PAIN_POINT_STRATEGY_STACK}

POLA PEMENANG SAAT INI:
${config.winning_patterns_json.length > 0 ? config.winning_patterns_json.map((w) => `- ${w}`).join("\n") : "- Belum ada data pemenang, pakai pola tajam yang alami."}

JANGAN DIULANG (POLA YANG TERBUKTI KURANG EFEKTIF):
${config.avoid_patterns_json.length > 0 ? config.avoid_patterns_json.map((w) => `- ${w}`).join("\n") : "- Belum ada."}

CONTOH POST PEMENANG SEBELUMNYA:
${winnersBlock || "- Belum ada."}

CATATAN STRATEGI TERBARU:
${config.strategy_notes || "- Fokus bangun kepercayaan & diskusi organik."}

DAFTAR POST TERAKHIR (JANGAN ULANGI TOPIK/KALIMAT YANG MIRIP):
${recentHooksBlock || "- Belum ada."}

ATURAN GAYA & FORMAT WAJIB (SANGAT PENTING):
1. Bahasa Indonesia ngobrol asli (seperti ngetik di Threads ke teman kerja): pakai "nggak"/"ga", "aja", "kerjaan", "tiap", "udah", "dapet", "pengin", "resign", "bos lama". HINDARI kata baku kaku ("tidak", "saja", "pekerjaan", "setiap", "demi", "sehingga", "melainkan").
2. KONSISTEN SAPAAN: pilih SATU sapaan saja dalam 1 post (mis. "kamu" atau "kita"), JANGAN lompat dari "kalian" ke "kita".
3. TANPA HIPERBOLA AI: dilarang drama lebay seperti "ujian mental paling nyata", "pura-pura pingsan", "fakta pahit". Pakai reaksi manusia normal ("pura-pura nggak kenal", "senyum tipis", "langsung pasang muka sibuk").
4. CONTOH SUARA PEMILIK AKUN (TIRU RASA BAHASANYA, BUKAN TOPIKNYA):
   - KAKU (AI, HINDARI): "Ketemu mantan atasan toxic di gedung kantor baru itu ujian mental paling nyata. Pas mata kalian tidak sengaja ketemu di lift, rasanya mau pura pura pingsan saja. Padahal kita sudah resmi resign dan pindah demi lingkungan yang lebih sehat."
   - NATURAL (BENAR): "Ketemu mantan atasan toxic di gedung kantor baru itu ujian mental banget.\\n\\nPas mata nggak sengaja lihat-lihatan di lift, rasanya pengin pura-pura nggak kenal aja. Padahal udah resign dan pindah ke tempat yang lebih sehat."
5. SUDUT SOLUSI & FAKTA NYATA: utamakan sudut solusi atau observasi manusiawi nyata. DILARANG mengarang angka statistik, persentase, atau testimoni palsu.
6. FORMAT SCANNABLE THREADS: WAJIB pecah teks jadi 3-4 paragraf pendek (1-2 kalimat per paragraf) yang dipisah baris kosong (\\n\\n). DILARANG menulis 1 blok paragraf panjang.
7. ATURAN HOOK 0,4 DETIK (ANTI-TEMPLATE): Baris PERTAMA sebelum \\n\\n WAJIB pendek tajam (maks 10-14 kata) dan langsung memicu rasa penasaran atau kontra-arus sehat (Salmon Effect, contoh pemicu: "underrated", "overrated", atau pernyataan berani yang realistis). DILARANG membuka dengan "Sering heran...", "Pernah merasa...", "Pernah nggak...", "Banyak orang...", "Tahukah kamu...", atau listicle basi ("3 tips...", "3 rekomendasi...", "5 cara...", "5 kesalahan...").
8. LINK HANYA DI REPLY: Post pertama (messages[0]) WAJIB 100% bebas URL agar jangkauan Threads maksimal.
9. ANGKA & TANDA BACA: Tulis angka pakai digit natural ("10 MB", "2 MB", "2 minggu", "3 detik"). WAJIB pakai tanda hubung biasa (-) pada kata ulang Indonesia ("pura-pura", "tiba-tiba", "diam-diam", "lihat-lihatan") dan tanda tanya (?) di akhir kalimat tanya.
10. HARAM pakai em-dash (—) atau en-dash (–). Pakai koma atau kalimat pendek saja.
11. HARAM pakai Markdown bold (**teks**) atau italic (*teks*).
12. HARAM klise AI ("Di era yang serba cepat", "Buka potensimu", "Solusi terbaik", "Game-changer", "Mari kita", "Ingatlah", "Bukan cuma X, tapi Y", "juga tidak").
13. JANGAN pakai hashtag dan JANGAN pakai emoji berlebihan (maksimal 1 atau 0 emoji).
14. JANGAN pernah menulis kata "komen", "komentar", "share", atau "bagikan".
15. Panjang setiap pesan di array "messages" maksimal 460 karakter.
16. JEMBATAN ANTARKLASTER: jika memakai istilah HR (mis. PKWT, ATS, salary anchor, onboarding), WAJIB langsung diterjemahkan ke bahasa universal pekerja/orang luar supaya tetap terbaca lintas komunitas.
17. GESEKAN PRODUKTIF (ANTI RAGE-BAIT): serang asumsi/kebiasaan sistem yang keliru, DILARANG menghina HR atau kandidat sebagai manusia (hinaan memicu mute/hide).
18. CEK 60 DETIK & DARK SOCIAL: pastikan (a) baris pertama jelas dalam 2 detik, (b) layak disimpan atau di-quote, (c) lolos "tes grup WA kantor 5 orang" (orang mau teruskan sambil bilang "baca ini"), dan (d) bukan rangkuman sopan generik.

Kembalikan HANYA JSON valid dengan format:
{
  "postGoal": "viral" | "engagement" | "lead",
  "hookPattern": "salah satu dari: ${HOOK_PATTERNS.join(" | ")}",
  "topicTag": "1 topik/community Threads Bahasa Indonesia yang relevan (2-3 kata, TANPA tanda titik atau &, maks 30 karakter, contoh: ${PILLAR_DEFAULT_TOPIC_TAGS[pillar].join(" / ")})",
  "hypothesis": "1 kalimat hipotesis singkat apa yang diuji/ditiru (maks 110 karakter)",
  "postFormat": "single" | "chain",
  "messages": ["pesan 1 (hook tajam bebas link)", "opsional pesan 2 (isi / self-reply link jika soft_sell)"]
}
`.trim();

  const parsed = await callGeminiJson<{
    postGoal?: string;
    hookPattern?: string;
    topicTag?: string;
    hypothesis?: string;
    postFormat?: "single" | "chain";
    messages?: string[];
  }>(prompt);

  let rawMessages = (parsed.messages ?? [])
    .map((m) => sanitizePostText(String(m || ""), 475))
    .filter(Boolean)
    .slice(0, 5);

  if (rawMessages.length === 0) {
    throw new Error("Gemini tidak mengembalikan teks post yang valid.");
  }

  // Humanizer rewrite gate: tangkap AI-slop, kata baku kaku, hiperbola lebay, & hook kepanjangan sebelum tayang!
  const slopIssues = detectThreadsAiSlop(rawMessages);
  if (slopIssues.length > 0) {
    try {
      const rewritePrompt = `
Tulis ulang draf Threads @catatancompany berikut agar terdengar 100% seperti orang Indonesia asli yang lagi ngobrol santai di Threads (BUKAN AI / bukan terjemahan bahasa Inggris).

MASALAH YANG HARUS DIPERBAIKI:
${slopIssues.map((s) => `- ${s}`).join("\n")}

DRAF ASLI:
${JSON.stringify(rawMessages)}

ATURAN WAJIB:
- Pertahankan inti makna, fakta, dan URL (jika ada di pesan ke-2).
- Ganti "tidak"->"nggak/ga", "saja"->"aja", "pekerjaan"->"kerjaan", "setiap"->"tiap".
- Buang hiperbola kartun ("paling nyata", "pura-pura pingsan") -> ganti reaksi manusia wajar.
- Pakai tanda hubung normal "-" untuk kata ulang ("pura-pura", "tiba-tiba", "diam-diam").
- Baris pertama maks 12-14 kata. Pakai "?" di akhir pertanyaan.
- Tetap pisah paragraf pendek dengan \\n\\n, tanpa em-dash, tanpa markdown bold/italic, tanpa "komen/share/bagikan".

Kembalikan HANYA JSON valid:
{ "messages": ["..."] }
`.trim();
      const rewritten = await callGeminiJson<{ messages?: string[] }>(rewritePrompt);
      const cleanRewritten = (rewritten.messages ?? [])
        .map((m) => sanitizePostText(String(m || ""), 475))
        .filter(Boolean)
        .slice(0, 5);
      if (cleanRewritten.length > 0) {
        rawMessages = cleanRewritten;
      }
    } catch {
      // Non-blocking fallback ke hasil awal yang sudah di-sanitize
    }
  }

  // Hard Anti-Duplicate Guard (mencegah spam/permanent disable ala kasus akun 100K Ahwy!)
  const dupCheck = findMostSimilarRecentPost(rawMessages[0] || "", recentPosts);
  if (dupCheck.tooSimilar) {
    try {
      const dedupPrompt = `
PERINGATAN ANTI-SPAM: Draf ini terlalu mirip (${Math.round(dupCheck.similarity * 100)}%) dengan post sebelumnya: "${dupCheck.matchedPreview}".
Tulis ulang total dengan sudut pandang (${perspective.label}), contoh situasi, dan kalimat pembuka yang 100% BERBEDA.

TOPIK: ${selectedTopic.topic}
PILAR: ${pillar}
DRAF TERLALU MIRIP: ${JSON.stringify(rawMessages)}

Aturan sama: Bahasa Indonesia ngobrol santai, 3-4 paragraf pendek (\\n\\n), hook baris pertama maks 12-14 kata, tanpa em-dash, tanpa markdown bold/italic, tanpa "komen/share/bagikan", link (jika ada) hanya di messages[1] dengan parafrase baru.
Kembalikan HANYA JSON valid: { "messages": ["..."] }
`.trim();
      const dedupRes = await callGeminiJson<{ messages?: string[] }>(dedupPrompt);
      const cleanDedup = (dedupRes.messages ?? [])
        .map((m) => sanitizePostText(String(m || ""), 475))
        .filter(Boolean)
        .slice(0, 5);
      if (cleanDedup.length > 0) {
        rawMessages = cleanDedup;
      }
    } catch {
      // Non-blocking fallback
    }
  }

  const messages = enforceReplyOnlyLinks(rawMessages);

  const fallbackTags = PILLAR_DEFAULT_TOPIC_TAGS[pillar];
  const rawTopicTag = (parsed.topicTag || fallbackTags[todayCount % fallbackTags.length] || "Karir")
    .replace(/[.&]/g, "")
    .trim()
    .slice(0, 40);

  const baseHyp = safeUnicode(String(parsed.hypothesis || "")).replace(/\u2014|\u2013/g, ",").trim();
  const taggedHyp = `[POV:${perspective.key}|${archetype.key}] ${baseHyp}`.trim().slice(0, 140);

  return {
    pillar,
    contentMode,
    ctaMode,
    hookPattern: (parsed.hookPattern || "Realita Kantor").trim().slice(0, 60),
    topicTag: rawTopicTag || "Karir",
    hypothesis: taggedHyp,
    postFormat: messages.length > 1 ? "chain" : "single",
    messages,
  };
}

async function waitForIgContainerReady(
  creationId: string,
  accessToken: string,
  maxAttempts = 8
): Promise<void> {
  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const stRes = await fetch(
      `https://graph.facebook.com/v22.0/${creationId}?fields=status_code,status&access_token=${encodeURIComponent(
        accessToken
      )}`
    );
    const stData = (await stRes.json().catch(() => ({}))) as {
      status_code?: string;
      status?: string;
      error?: { message?: string };
    };
    if (stData.status_code === "FINISHED") return;
    if (stData.status_code === "ERROR" || stData.status_code === "EXPIRED") {
      throw new Error(
        `IG media processing gagal: ${stData.status_code}${
          stData.status ? ` (${stData.status})` : ""
        }${stData.error?.message ? ` - ${stData.error.message}` : ""}`
      );
    }
  }
}

export async function publishCatatanCompanyIgFeed(postId?: string): Promise<{
  mediaId: string;
  permalink?: string;
  slidesCount: number;
  postId: string;
}> {
  const sb = getSupabaseAdmin();
  const token = await getDecryptedOAuthToken("meta_catatancompany");
  if (!token) {
    throw new Error(
      "Akun Instagram @catatancompany belum terhubung. Hubungkan lewat Settings -> Meta Auto (@catatancompany)."
    );
  }
  const igUserId = String(token.metadata.ig_user_id || "");
  if (!igUserId) {
    throw new Error(
      "IG Business/Creator ID tidak ditemukan untuk @catatancompany. Pastikan IG sudah terhubung ke Facebook Page Catatan Company."
    );
  }

  let post: {
    id: string;
    root_text: string;
    replies_json: unknown;
    topic_tag: string | null;
    pillar: string | null;
  } | null = null;

  if (postId) {
    const { data, error } = await sb
      .from("threads_auto_posts")
      .select("id, root_text, replies_json, topic_tag, pillar")
      .eq("id", postId)
      .maybeSingle();
    if (error || !data) throw new Error("Post tidak ditemukan di database.");
    post = data;
  } else {
    // Pilih otomatis 1 post terbaik 7 hari terakhir yang belum tayang di IG (utamakan evergreen non-info_loker)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: candidates } = await sb
      .from("threads_auto_posts")
      .select("id, root_text, replies_json, topic_tag, pillar, engagement_score, created_at")
      .eq("status", "published")
      .neq("pillar", "info_loker")
      .is("ig_media_id", null)
      .gte("created_at", sevenDaysAgo)
      .order("engagement_score", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1);
    post = candidates?.[0] ?? null;

    if (!post) {
      const { data: fallback } = await sb
        .from("threads_auto_posts")
        .select("id, root_text, replies_json, topic_tag, pillar")
        .eq("status", "published")
        .is("ig_media_id", null)
        .order("created_at", { ascending: false })
        .limit(1);
      post = fallback?.[0] ?? null;
    }
    if (!post) {
      throw new Error("Belum ada post Threads baru yang belum dipublish ke IG Carousel.");
    }
  }

  const appUrl = (
    process.env.NEXT_PUBLIC_APP_URL || "https://talent-up-publisher-z5w7.vercel.app"
  ).replace(/\/$/, "");

  const slides = buildMonographSlides(post);
  const slideUrls = slides.map(
    (s) => `${appUrl}/api/catatancompany/carousel/${post.id}/${s.index}`
  );
  const caption = buildMonographCaption(post);

  // 1. Buat seluruh child container carousel secara paralel
  const childIds = await Promise.all(
    slideUrls.map(async (imageUrl, idx) => {
      const cRes = await fetch(`https://graph.facebook.com/v22.0/${igUserId}/media`, {
        method: "POST",
        body: new URLSearchParams({
          image_url: imageUrl,
          is_carousel_item: "true",
          access_token: token.accessToken,
        }),
      });
      const cData = (await cRes.json().catch(() => ({}))) as {
        id?: string;
        error?: { message?: string };
      };
      if (!cRes.ok || !cData.id) {
        throw new Error(
          `IG carousel slide ${idx + 1} gagal: ${cData.error?.message || cRes.statusText}`
        );
      }
      return cData.id;
    })
  );

  // 2. Tunggu seluruh slide selesai diproses Meta secara paralel
  await Promise.all(childIds.map((cid) => waitForIgContainerReady(cid, token.accessToken, 8)));

  // 3. Buat container induk CAROUSEL
  const createRes = await fetch(`https://graph.facebook.com/v22.0/${igUserId}/media`, {
    method: "POST",
    body: new URLSearchParams({
      media_type: "CAROUSEL",
      children: childIds.join(","),
      caption,
      access_token: token.accessToken,
    }),
  });
  const createData = (await createRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!createRes.ok || !createData.id) {
    throw new Error(
      `IG create carousel gagal: ${createData.error?.message || createRes.statusText}`
    );
  }

  const creationId = createData.id;
  await waitForIgContainerReady(creationId, token.accessToken, 8);

  const pubRes = await fetch(`https://graph.facebook.com/v22.0/${igUserId}/media_publish`, {
    method: "POST",
    body: new URLSearchParams({
      creation_id: creationId,
      access_token: token.accessToken,
    }),
  });
  const pubData = (await pubRes.json().catch(() => ({}))) as {
    id?: string;
    error?: { message?: string };
  };
  if (!pubRes.ok || !pubData.id) {
    throw new Error(`IG publish gagal: ${pubData.error?.message || pubRes.statusText}`);
  }

  let permalink: string | undefined;
  try {
    const pRes = await fetch(
      `https://graph.facebook.com/v22.0/${pubData.id}?fields=permalink&access_token=${encodeURIComponent(
        token.accessToken
      )}`
    );
    const pData = (await pRes.json().catch(() => ({}))) as { permalink?: string };
    if (pData.permalink) permalink = pData.permalink;
  } catch {
    // Optional
  }

  await sb
    .from("threads_auto_posts")
    .update({
      ig_media_id: pubData.id,
      ig_permalink: permalink ?? null,
      ig_posted_at: new Date().toISOString(),
    })
    .eq("id", post.id);

  return { mediaId: pubData.id, permalink, slidesCount: slides.length, postId: post.id };
}

async function runCatatanCompanyJobCycle(
  phase: "day1" | "day2",
  postDate: string,
  slotLabel: string
) {
  const sb = getSupabaseAdmin();

  if (phase === "day1") {
    // Prioritaskan loker manual dari owner (source_ats = 'manual') yang jadwalnya sudah jatuh tempo (posted_date <= hari ini),
    // lalu lanjut ke loker hasil scanner otomatis untuk slot kosong berikutnya.
    const { data: queuedRows, error } = await sb
      .from("job_post_queue")
      .select("*")
      .eq("status", "queued")
      .or(`posted_date.is.null,posted_date.lte.${postDate}`)
      .order("posted_date", { ascending: true, nullsFirst: false })
      .order("created_at", { ascending: true })
      .limit(20);

    if (error) {
      throw new Error(`Query job_post_queue Day 1 gagal: ${error.message}`);
    }

    const orderedQueue = [...((queuedRows ?? []) as JobQueueRow[])].sort((a, b) => {
      const aManual = a.source_ats === "manual" ? 0 : 1;
      const bManual = b.source_ats === "manual" ? 0 : 1;
      if (aManual !== bManual) return aManual - bManual;
      const aDate = a.posted_date || "9999-12-31";
      const bDate = b.posted_date || "9999-12-31";
      if (aDate !== bDate) return aDate.localeCompare(bDate);
      return a.created_at.localeCompare(b.created_at);
    });

    let chosen: JobQueueRow | null = null;
    for (const row of orderedQueue) {
      const check = await verifyJobLive(row);
      if (check.valid) {
        chosen = row;
        break;
      }
      await sb
        .from("job_post_queue")
        .update({ status: "expired", error_message: check.reason || "Expired sebelum Day 1", updated_at: new Date().toISOString() })
        .eq("id", row.id);
    }

    if (!chosen) {
      return null;
    }

    // Pasangkan 1 cadangan industri sama bila tersedia
    const { data: backupCandidate } = await sb
      .from("job_post_queue")
      .select("id")
      .eq("status", "backup")
      .eq("industry", chosen.industry)
      .is("paired_primary_id", null)
      .limit(1)
      .maybeSingle();

    const draft = buildJobTeaserMessages(chosen);
    const published = await publishThreadsChain(draft.messages, "threads_catatancompany", {
      topicTag: draft.topicTag,
    });

    const { data: insertedPost } = await sb
      .from("threads_auto_posts")
      .insert({
        post_date: postDate,
        slot_label: slotLabel,
        pillar: "info_loker",
        content_mode: "exploit_80",
        cta_mode: "organic",
        hook_pattern: "Teaser Info Loker",
        topic_tag: draft.topicTag,
        hypothesis: `Teaser loker ${chosen.work_mode} industri ${chosen.industry} (Day 1)`,
        source: "auto_job_day1",
        post_format: "single",
        root_thread_id: published.rootId,
        permalink: published.permalink ?? null,
        root_text: draft.messages[0],
        replies_json: [],
        status: "published",
      })
      .select("id")
      .single();

    await sb
      .from("job_post_queue")
      .update({
        status: "teased",
        cycle_date: postDate,
        last_verified_at: new Date().toISOString(),
        day1_post_id: insertedPost?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", chosen.id);

    if (backupCandidate?.id) {
      await sb
        .from("job_post_queue")
        .update({ paired_primary_id: chosen.id, updated_at: new Date().toISOString() })
        .eq("id", backupCandidate.id);
    }

    return {
      ok: true,
      skipped: false,
      jobCyclePhase: "day1",
      jobId: chosen.id,
      industry: chosen.industry,
      postDate,
      id: insertedPost?.id ?? null,
      pillar: "info_loker",
      contentMode: "exploit_80",
      ctaMode: "organic",
      hookPattern: "Teaser Info Loker",
      topicTag: draft.topicTag,
      rootThreadId: published.rootId,
      permalink: published.permalink ?? null,
      messages: draft.messages,
    };
  }

  // Day 2: re-verify loker yang sudah di-teaser; fallback ke cadangan industri sama bila expired
  const { data: teasedRow, error: teasedErr } = await sb
    .from("job_post_queue")
    .select("*")
    .eq("status", "teased")
    .order("cycle_date", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (teasedErr) {
    throw new Error(`Query job_post_queue Day 2 gagal: ${teasedErr.message}`);
  }
  if (!teasedRow) {
    return null;
  }

  const { data: backupRows } = await sb
    .from("job_post_queue")
    .select("*")
    .in("status", ["backup", "queued"])
    .order("posted_date", { ascending: false })
    .limit(20);

  const primary = teasedRow as JobQueueRow;
  const resolved = await resolveDay2Job(primary, (backupRows ?? []) as JobQueueRow[], verifyJobLive);

  for (const expId of resolved.expiredIds) {
    await sb
      .from("job_post_queue")
      .update({
        status: "expired",
        error_message: expId === primary.id ? resolved.expiredReason || "Expired sebelum Day 2" : "Link tidak aktif saat re-verify Day 2",
        updated_at: new Date().toISOString(),
      })
      .eq("id", expId);
  }

  if (!resolved.selected) {
    await sendTelegramReport(
      `PERINGATAN Info Loker Day 2 (${postDate})\nLoker yang di-teaser (${primary.company} - ${primary.title}) tutup dan tidak ada cadangan aktif tersisa. Slot dialihkan ke post reguler.`
    );
    return null;
  }

  const target = resolved.selected;
  const draft = buildJobDropMessages(target, { replacedPrimary: resolved.replacedPrimary });
  const published = await publishThreadsChain(draft.messages, "threads_catatancompany", {
    topicTag: draft.topicTag,
  });

  const { data: insertedPost } = await sb
    .from("threads_auto_posts")
    .insert({
      post_date: postDate,
      slot_label: slotLabel,
      pillar: "info_loker",
      content_mode: "exploit_80",
      cta_mode: "soft_sell",
      hook_pattern: resolved.replacedPrimary ? "Drop Info Loker (Fallback)" : "Drop Info Loker",
      topic_tag: draft.topicTag,
      hypothesis: `Drop loker ${target.apply_method} industri ${target.industry}${resolved.replacedPrimary ? " (pengganti expired)" : ""}`,
      source: "auto_job_day2",
      post_format: draft.messages.length > 1 ? "chain" : "single",
      root_thread_id: published.rootId,
      permalink: published.permalink ?? null,
      root_text: draft.messages[0],
      replies_json: draft.messages.slice(1),
      status: "published",
    })
    .select("id")
    .single();

  if (resolved.replacedPrimary) {
    await sb
      .from("job_post_queue")
      .update({ replaced_by_id: target.id, updated_at: new Date().toISOString() })
      .eq("id", primary.id);
  }

  await sb
    .from("job_post_queue")
    .update({
      status: "dropped",
      last_verified_at: new Date().toISOString(),
      day2_post_id: insertedPost?.id ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", target.id);

  return {
    ok: true,
    skipped: false,
    jobCyclePhase: "day2",
    replacedPrimary: resolved.replacedPrimary,
    jobId: target.id,
    company: target.company,
    industry: target.industry,
    applyMethod: target.apply_method,
    postDate,
    id: insertedPost?.id ?? null,
    pillar: "info_loker",
    contentMode: "exploit_80",
    ctaMode: "soft_sell",
    hookPattern: resolved.replacedPrimary ? "Drop Info Loker (Fallback)" : "Drop Info Loker",
    topicTag: draft.topicTag,
    rootThreadId: published.rootId,
    permalink: published.permalink ?? null,
    messages: draft.messages,
  };
}

export async function runCatatanCompanyPost(options?: {
  force?: boolean;
  slotLabel?: string;
}) {
  const sb = getSupabaseAdmin();
  const config = await getCatatanAutoConfig();
  const postDate = getJakartaDateString();

  if (!options?.force && !config.enabled) {
    return { ok: true, skipped: true, reason: "Auto-posting @catatancompany sedang OFF." };
  }

  const { count: todayCount } = await sb
    .from("threads_auto_posts")
    .select("id", { count: "exact", head: true })
    .eq("post_date", postDate)
    .eq("status", "published");

  if (!options?.force && (todayCount ?? 0) >= config.daily_post_limit) {
    return {
      ok: true,
      skipped: true,
      reason: `Batas harian (${config.daily_post_limit} post) untuk ${postDate} sudah tercapai.`,
      todayCount: todayCount ?? 0,
    };
  }

  // Guardrail anti-dobel: cegah posting jika ada post < 20 menit terakhir (DB atau live Threads)
  if (!options?.force) {
    const twentyMinAgo = Date.now() - 20 * 60 * 1000;
    const { data: lastDbPost } = await sb
      .from("threads_auto_posts")
      .select("created_at")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastDbPost?.created_at && new Date(lastDbPost.created_at).getTime() > twentyMinAgo) {
      return {
        ok: true,
        skipped: true,
        reason: "Cooldown 20 menit aktif (post terakhir di DB terlalu dekat).",
      };
    }

    try {
      const liveRecent = await fetchThreadsUserPosts("threads_catatancompany", 3);
      if (liveRecent[0]?.timestamp && new Date(liveRecent[0].timestamp).getTime() > twentyMinAgo) {
        return {
          ok: true,
          skipped: true,
          reason: "Cooldown 20 menit aktif (terdeteksi post live < 20 menit di Threads).",
        };
      }
    } catch {
      // Abaikan jika gagal baca live list
    }

    // Cek kuota harian Threads API (threads_publishing_limit)
    const limit = await fetchThreadsPublishingLimit("threads_catatancompany");
    if (limit && limit.quotaUsage >= limit.quotaTotal) {
      return {
        ok: true,
        skipped: true,
        reason: `Kuota harian Threads API penuh (${limit.quotaUsage}/${limit.quotaTotal}).`,
      };
    }
  }

  // Siklus Info Loker Valid di slot 17:30 WIB (3x/minggu: Sen/Rab/Jum Day 1 teaser, Sel/Kam/Sab Day 2 drop)
  if (options?.slotLabel === "17:30") {
    const dow = getJakartaDayOfWeek();
    const jobPhase: "day1" | "day2" | null =
      dow === 1 || dow === 3 || dow === 5
        ? "day1"
        : dow === 2 || dow === 4 || dow === 6
        ? "day2"
        : null;
    if (jobPhase) {
      try {
        const jobResult = await runCatatanCompanyJobCycle(jobPhase, postDate, "17:30");
        if (jobResult) {
          if (process.env.GEMINI_API_KEY) {
            try {
              await runQuickCommentReplies(3);
            } catch {
              // Non-blocking
            }
          }
          return jobResult;
        }
        console.warn(`[catatancompany] Antrean loker kosong untuk ${jobPhase} (${postDate}), fallback ke post reguler.`);
      } catch (jobErr) {
        const msg = jobErr instanceof Error ? jobErr.message : String(jobErr);
        console.error(`[catatancompany] Job cycle ${jobPhase} gagal, fallback reguler:`, msg);
        await sendTelegramReport(`PERINGATAN Info Loker ${jobPhase} (${postDate})\nDetail: ${msg}\nSlot 17:30 WIB dialihkan ke post reguler.`);
      }
    }
  }

  // Hitung sequenceIndex khusus post reguler (kecuali info_loker) agar rotasi tetap seimbang
  const [{ count: totalPublished }, { data: recentRows }] = await Promise.all([
    sb
      .from("threads_auto_posts")
      .select("id", { count: "exact", head: true })
      .eq("status", "published")
      .neq("pillar", "info_loker"),
    sb
      .from("threads_auto_posts")
      .select("root_text, pillar, hook_pattern, is_winner")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  const generated = await generateCatatanCompanyPost(
    config,
    (recentRows ?? []) as Array<{
      root_text: string;
      pillar: string;
      hook_pattern: string | null;
      is_winner: boolean;
    }>,
    totalPublished ?? 0
  );

  try {
    const published = await publishThreadsChain(
      generated.messages,
      "threads_catatancompany",
      { topicTag: generated.topicTag }
    );

    const { data: inserted } = await sb
      .from("threads_auto_posts")
      .insert({
        post_date: postDate,
        slot_label: options?.slotLabel || (options?.force ? "manual" : "cron"),
        pillar: generated.pillar,
        content_mode: generated.contentMode,
        cta_mode: generated.ctaMode,
        hook_pattern: generated.hookPattern,
        topic_tag: generated.topicTag,
        hypothesis: generated.hypothesis || null,
        source: "auto",
        post_format: generated.postFormat,
        root_thread_id: published.rootId,
        permalink: published.permalink ?? null,
        root_text: generated.messages[0],
        replies_json: generated.messages.slice(1),
        status: "published",
      })
      .select("id, root_thread_id, permalink")
      .single();

    // Single IG Feed card diganti oleh IG Carousel Monograf terjadwal malam (Sel/Kam/Min 20:30 WIB)
    // lewat .github/workflows/cron-catatancompany-carousel.yml agar tidak dobel & tidak tabrakan dgn Reels.
    const igFeedResult: { ok: true; mediaId: string; permalink?: string } | { ok: false; skipped?: boolean; error?: string } = {
      ok: false,
      skipped: true,
    };

    // Quick non-blocking auto-reply (maks 3 komentar baru < 48 jam) agar post pagi/siang cepat dapat interaksi!
    if (process.env.GEMINI_API_KEY) {
      try {
        await runQuickCommentReplies(3);
      } catch {
        // Non-blocking
      }
    }

    return {
      ok: true,
      skipped: false,
      postDate,
      id: inserted?.id ?? null,
      pillar: generated.pillar,
      contentMode: generated.contentMode,
      ctaMode: generated.ctaMode,
      hookPattern: generated.hookPattern,
      topicTag: generated.topicTag,
      rootThreadId: published.rootId,
      permalink: published.permalink ?? null,
      messages: generated.messages,
      igFeed: igFeedResult,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal publish ke @catatancompany.";
    await sb.from("threads_auto_posts").insert({
      post_date: postDate,
      slot_label: options?.slotLabel || (options?.force ? "manual" : "cron"),
      pillar: generated.pillar,
      content_mode: generated.contentMode,
      cta_mode: generated.ctaMode,
      hook_pattern: generated.hookPattern,
      post_format: generated.postFormat,
      root_text: generated.messages[0],
      replies_json: generated.messages.slice(1),
      status: "failed",
      error_message: message,
    });
    await sendTelegramReport(
      `ERROR Auto-Post Threads @catatancompany (${postDate} | slot ${options?.slotLabel || "cron"})\nPilar: ${generated.pillar}\nDetail: ${message}`
    );
    if (err && typeof err === "object") {
      (err as { telegramNotified?: boolean }).telegramNotified = true;
    }
    throw err;
  }
}

interface PendingCommentCandidate {
  commentId: string;
  username: string;
  text: string;
  postText: string;
}

function formatReplyPermissionHint(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const isPerm =
    (err instanceof ThreadsReplyApiError && err.isPermissionError) ||
    /permission|threads_read_replies|not authorized|oauth|access token/i.test(msg);
  return isPerm
    ? `${msg} (Pastikan izin threads_read_replies aktif di Meta Developer Portal lalu klik Hubungkan Ulang @catatancompany di /settings)`
    : msg;
}

export type CommentSentiment = "supportive" | "relate" | "asking" | "angry_system" | "critical";

export function classifyCommentSentiment(text: string): CommentSentiment {
  const t = text.toLowerCase();
  if (/[?]|\b(gimana|bagaimana|kenapa|kapan|mending|cara|boleh tanya|saran|tips)\b/i.test(t)) {
    return "asking";
  }
  if (/\b(nggak setuju|ga setuju|kurang setuju|salah|lebay|oversimplif|tapi kan|menurutku beda|ngawur|bohong)\b/i.test(t)) {
    return "critical";
  }
  if (/\b(toxic|parah|muak|capek|kesel|marah|ngeselin|zalim|eksploit|curang|red flag|parah banget|ghosting|umr)\b/i.test(t)) {
    return "angry_system";
  }
  if (/\b(relate|sama banget|pernah|ngalamin|dialamin|persis|gue banget|aku banget|kejadian|di kantorku|di tempatku)\b/i.test(t)) {
    return "relate";
  }
  return "supportive";
}

export type GrowthPhase = "gradual" | "breakout" | "cooling_down" | "maintenance";

export function evaluateFollowerVelocity(
  currentFollowers: number | null,
  history: Array<{ followers_count: number | null; created_at: string }>
): {
  dailyVelocity: number | null;
  peakDailyVelocity: number | null;
  phase: GrowthPhase | null;
  conservative30dProjection: number | null;
} {
  if (currentFollowers === null) {
    return { dailyVelocity: null, peakDailyVelocity: null, phase: null, conservative30dProjection: null };
  }
  const valid = history
    .filter((h): h is { followers_count: number; created_at: string } => typeof h.followers_count === "number")
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  const prev = valid.find((h) => Date.now() - new Date(h.created_at).getTime() >= 12 * 60 * 60 * 1000);
  if (!prev) {
    return { dailyVelocity: null, peakDailyVelocity: null, phase: null, conservative30dProjection: null };
  }
  const daysElapsed = Math.max(0.5, (Date.now() - new Date(prev.created_at).getTime()) / (1000 * 60 * 60 * 24));
  const dailyVelocity = Number(((currentFollowers - prev.followers_count) / daysElapsed).toFixed(1));

  // Hitung peak velocity dari pasangan riwayat harian sebelumnya
  let peakDailyVelocity = dailyVelocity;
  for (let i = 0; i < valid.length - 1; i++) {
    const newer = valid[i];
    const older = valid[i + 1];
    const d = (new Date(newer.created_at).getTime() - new Date(older.created_at).getTime()) / (1000 * 60 * 60 * 24);
    if (d < 0.5) continue;
    const v = Number(((newer.followers_count - older.followers_count) / d).toFixed(1));
    if (v > peakDailyVelocity) peakDailyVelocity = v;
  }

  let phase: GrowthPhase = "gradual";
  if (dailyVelocity >= 20 && peakDailyVelocity >= 20 && dailyVelocity >= peakDailyVelocity * 0.85) {
    phase = "breakout";
  } else if (peakDailyVelocity >= 20 && dailyVelocity >= peakDailyVelocity * 0.45) {
    phase = "cooling_down";
  } else if (peakDailyVelocity >= 20 && dailyVelocity >= peakDailyVelocity * 0.2) {
    phase = "maintenance";
  }

  // Proyeksi konservatif -80% haircut (metode kalibrasi ekspektasi Ahwy)
  const conservative30dProjection =
    dailyVelocity > 0 ? Math.round(currentFollowers + dailyVelocity * 30 * 0.2) : currentFollowers;

  return { dailyVelocity, peakDailyVelocity, phase, conservative30dProjection };
}

async function collectPendingCommentCandidates(
  posts: Array<{ rootId: string; postText: string; permalink?: string }>,
  options: { maxCandidates: number; harvestQuestions?: boolean; maxSensitiveAlerts?: number }
): Promise<{
  candidates: PendingCommentCandidate[];
  sensitiveAlerts: Array<{ username: string; text: string; postUrl: string }>;
  harvestedQuestions: string[];
  sentimentCounts: Record<CommentSentiment, number>;
  readError: string | null;
}> {
  const candidates: PendingCommentCandidate[] = [];
  const sensitiveAlerts: Array<{ username: string; text: string; postUrl: string }> = [];
  const harvestedQuestions: string[] = [];
  const sentimentCounts: Record<CommentSentiment, number> = {
    supportive: 0,
    relate: 0,
    asking: 0,
    angry_system: 0,
    critical: 0,
  };
  let readError: string | null = null;
  const maxSensitive = options.maxSensitiveAlerts ?? 0;

  const validPosts = posts.filter((p) => Boolean(p.rootId));
  let stopForPermission = false;
  for (let i = 0; i < validPosts.length && !stopForPermission; i += 5) {
    if (candidates.length >= options.maxCandidates) break;
    const chunk = validPosts.slice(i, i + 5);
    const settled = await Promise.all(
      chunk.map(async (post) => {
        try {
          const items = await fetchThreadsConversation(post.rootId, "threads_catatancompany", {
            strict: true,
            limit: 50,
          });
          return { post, items, err: null as unknown };
        } catch (err) {
          return { post, items: null, err };
        }
      })
    );

    for (const res of settled) {
      if (res.err || !res.items) {
        if (!readError) readError = formatReplyPermissionHint(res.err);
        if (res.err instanceof ThreadsReplyApiError && res.err.isPermissionError) {
          stopForPermission = true;
          break;
        }
        continue;
      }

      const { post, items } = res;
      // Ground truth dari /conversation: kumpulkan semua parent comment ID yang sudah dibalas akun sendiri
      const repliedByMeToIds = new Set(
        items.filter((x) => x.isOwnedByMe && x.repliedToId).map((x) => x.repliedToId!)
      );

      for (const rep of items) {
        if (rep.isOwnedByMe) continue;
        sentimentCounts[classifyCommentSentiment(rep.text)] += 1;

        if (
          options.harvestQuestions &&
          harvestedQuestions.length < 3 &&
          rep.text.trim().length >= 18 &&
          /[?]|gimana|kenapa|mending|cara\b|butuh\b|susah\b/i.test(rep.text)
        ) {
          harvestedQuestions.push(
            safeUnicode(rep.text).replace(/\s+/g, " ").replace(/\u2014|\u2013/g, ",").trim().slice(0, 110)
          );
        }

        if (repliedByMeToIds.has(rep.id)) continue;

        if (SENSITIVE_COMMENT_REGEX.test(rep.text)) {
          if (maxSensitive > 0 && sensitiveAlerts.length < maxSensitive) {
            sensitiveAlerts.push({
              username: rep.username,
              text: rep.text.slice(0, 220),
              postUrl: post.permalink || "-",
            });
          }
          continue;
        }

        if (candidates.length >= options.maxCandidates) break;
        candidates.push({
          commentId: rep.id,
          username: rep.username,
          text: rep.text.slice(0, 260),
          postText: post.postText.slice(0, 180),
        });
      }
    }
  }

  return { candidates, sensitiveAlerts, harvestedQuestions, sentimentCounts, readError };
}

export async function runQuickCommentReplies(
  maxReplies = 3,
  options?: { windowMinutes?: number; maxPosts?: number; alertOnReadError?: boolean }
): Promise<{ sent: number; readError: string | null; sendError: string | null }> {
  const sb = getSupabaseAdmin();
  const windowMs = (options?.windowMinutes ?? 48 * 60) * 60 * 1000;
  const maxPosts = options?.maxPosts ?? 10;
  const alertOnReadError = options?.alertOnReadError ?? true;
  const sinceIso = new Date(Date.now() - windowMs).toISOString();
  const { data: rows } = await sb
    .from("threads_auto_posts")
    .select("id, root_thread_id, root_text, permalink")
    .eq("status", "published")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(maxPosts);

  if (!rows || rows.length === 0) {
    return { sent: 0, readError: null, sendError: null };
  }

  const { candidates, readError } = await collectPendingCommentCandidates(
    rows.map((r) => ({
      rootId: String(r.root_thread_id || ""),
      postText: String(r.root_text || ""),
      permalink: r.permalink ? String(r.permalink) : undefined,
    })),
    { maxCandidates: maxReplies }
  );

  if (readError && alertOnReadError) {
    await sendTelegramReport(`ERROR Baca Komentar Threads @catatancompany (quick)\nDetail: ${readError}`);
  }
  if (candidates.length === 0) return { sent: 0, readError, sendError: null };

  const replyPrompt = `Balas singkat dan chill (1 kalimat maks 140 karakter, santai Bahasa Indonesia, boleh 1 emoji relevan, tanpa em-dash/harga/link/markdown):\n${candidates.map((c, i) => `${i + 1}. [id:${c.commentId}] @${c.username}: "${c.text}"`).join("\n")}\nJSON valid saja: { "replies": [{ "commentId": "...", "text": "..." }] }`;
  const generated = await callGeminiJson<{ replies?: Array<{ commentId?: string; text?: string }> }>(replyPrompt);
  const validIds = new Set(candidates.map((c) => c.commentId));
  let sent = 0;
  let sendError: string | null = null;
  for (const item of (generated.replies ?? []).slice(0, maxReplies)) {
    const cid = String(item.commentId || "").trim();
    const txt = safeUnicode(String(item.text || "")).replace(/\u2014|\u2013/g, ",").replace(/\*\*([^*]+)\*\*/g, "$1").trim().slice(0, 180);
    if (!cid || !validIds.has(cid) || !txt) continue;
    try {
      await replyToThreadsComment(cid, txt, "threads_catatancompany");
      sent += 1;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[catatancompany] Gagal balas komentar ${cid}:`, msg);
      if (!sendError) sendError = msg;
    }
  }
  if (sendError) {
    await sendTelegramReport(`ERROR Balas Komentar Threads @catatancompany (quick)\nDetail: ${sendError}`);
  }
  return { sent, readError, sendError };
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(1))
    : sorted[mid];
}

export function evaluateGrowthSignal(maturePosts: Array<{ id: string; views: number; created_at: string }>): {
  medianViews: number;
  hitThreshold: number;
  hitIds: Set<string>;
  streakActive: boolean;
  ideaSwitchWarning: boolean;
  warmupPhase: boolean;
  signalNote: string;
} {
  const ordered = [...maturePosts].sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
  );
  const medianViews = computeMedian(ordered.slice(0, 20).map((p) => p.views));
  const hitThreshold = Math.max(50, Math.round(medianViews * 3));
  const hitIds = new Set(ordered.filter((p) => p.views >= hitThreshold).map((p) => p.id));
  const streakActive = ordered.slice(0, 5).some((p) => hitIds.has(p.id));
  const warmupPhase = ordered.length < 10;
  const ideaSwitchWarning = ordered.length >= 20 && hitIds.size === 0;

  let signalNote = "";
  if (streakActive) {
    signalNote = `STREAK AKTIF (hit >= ${hitThreshold} views, 3x median ${medianViews}). Ulangi resep/format pemenang dengan twist baru untuk 5 post berikutnya!`;
  } else if (ideaSwitchWarning) {
    signalNote = `SINYAL GANTI IDE: ${ordered.length} post matang belum tembus 1 hit (>= 3x median ${medianViews}). Ganti ide/sudut cerita, bukan jam posting.`;
  } else if (warmupPhase) {
    signalNote = `Masa pemanasan (${ordered.length}/10 post matang). Terus uji format paten sebelum menilai ide.`;
  }

  return { medianViews, hitThreshold, hitIds, streakActive, ideaSwitchWarning, warmupPhase, signalNote };
}

export async function runCatatanCompanyEvaluation(periodType: CatatanEvalPeriod = "daily") {
  const startedAt = Date.now();
  const sb = getSupabaseAdmin();
  const config = await getCatatanAutoConfig();
  const periodDate = getJakartaDateString();

  // 0. Tarik 25 post terakhir langsung dari Threads API agar post MANUAL ikut dievaluasi & masuk pool 80%!
  let manualSyncedCount = 0;
  try {
    const livePosts = await fetchThreadsUserPosts("threads_catatancompany", 25);
    const liveIds = livePosts.map((p) => p.id);
    if (liveIds.length > 0) {
      const { data: existingRows } = await sb
        .from("threads_auto_posts")
        .select("root_thread_id")
        .in("root_thread_id", liveIds);
      const existingSet = new Set(
        (existingRows ?? []).map((r) => String(r.root_thread_id || ""))
      );

      for (const lp of livePosts) {
        if (!lp.id || existingSet.has(lp.id) || !lp.text.trim()) continue;
        const postDateWib = getJakartaDateString(new Date(lp.timestamp));
        await sb.from("threads_auto_posts").insert({
          post_date: postDateWib,
          slot_label: "manual-live",
          pillar: "realita_kerja",
          content_mode: "explore_20",
          cta_mode: "organic",
          hook_pattern: "Manual Owner Post",
          source: "manual",
          post_format: "single",
          root_thread_id: lp.id,
          permalink: lp.permalink ?? null,
          root_text: safeUnicode(lp.text).trim().slice(0, 500),
          replies_json: [],
          status: "published",
          created_at: lp.timestamp,
        });
        manualSyncedCount += 1;
      }
    }
  } catch {
    // Non-blocking: lanjut evaluasi dari data DB yang sudah ada
  }

  // Ambil jumlah followers terbaru (best-effort)
  const followersCount = await fetchThreadsFollowersCount("threads_catatancompany");

  // 1. Sync metrik untuk post published 14 hari terakhir (maks 25 post agar aman di batas 60s)
  const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
  const { data: posts } = await sb
    .from("threads_auto_posts")
    .select("*")
    .eq("status", "published")
    .gte("created_at", sinceIso)
    .order("created_at", { ascending: false })
    .limit(25);

  const syncedPosts: Array<{
    id: string;
    pillar: string;
    slot_label: string | null;
    source: string;
    hook_pattern: string | null;
    content_mode: string;
    cta_mode: string;
    root_text: string;
    created_at: string;
    ageHours: number;
    views: number;
    likes: number;
    replies_count: number;
    reposts: number;
    quotes: number;
    engagement_score: number;
  }> = [];

  let syncErrors = 0;
  const rowsToSync = posts ?? [];
  const syncTimestamp = new Date().toISOString();
  for (let i = 0; i < rowsToSync.length; i += 5) {
    const chunk = rowsToSync.slice(i, i + 5);
    const chunkResults = await Promise.all(
      chunk.map(async (row) => {
        let views = Number(row.views ?? 0);
        let likes = Number(row.likes ?? 0);
        let repliesCount = Number(row.replies_count ?? 0);
        let reposts = Number(row.reposts ?? 0);
        let quotes = Number(row.quotes ?? 0);
        let hadError = false;

        if (row.root_thread_id) {
          try {
            const insights = await fetchThreadsPostInsights(
              String(row.root_thread_id),
              "threads_catatancompany"
            );
            views = insights.views;
            likes = insights.likes;
            repliesCount = insights.replies;
            reposts = insights.reposts;
            quotes = insights.quotes;
          } catch {
            hadError = true;
          }
        }

        // Bobot komunitas: replies & quotes lebih tinggi + rasio diskusi per 1K views (HeVGYmh_hfU & Num-GMBcrtg)
        const convBonus = views >= 100 ? ((repliesCount + quotes) / views) * 500 : 0;
        const score = Number(
          (likes * 2 + repliesCount * 5 + reposts * 3 + quotes * 5 + views * 0.04 + convBonus).toFixed(2)
        );
        const createdAtStr = String(row.created_at ?? syncTimestamp);
        const ageHours = (Date.now() - new Date(createdAtStr).getTime()) / (1000 * 60 * 60);

        await sb
          .from("threads_auto_posts")
          .update({
            views,
            likes,
            replies_count: repliesCount,
            reposts,
            quotes,
            engagement_score: score,
            metrics_synced_at: syncTimestamp,
          })
          .eq("id", row.id);

        return {
          hadError,
          post: {
            id: String(row.id),
            pillar: String(row.pillar),
            slot_label: row.slot_label ? String(row.slot_label) : null,
            source: String(row.source ?? "auto"),
            hook_pattern: row.hook_pattern ? String(row.hook_pattern) : null,
            content_mode: String(row.content_mode),
            cta_mode: String(row.cta_mode),
            root_text: String(row.root_text),
            created_at: createdAtStr,
            ageHours,
            views,
            likes,
            replies_count: repliesCount,
            reposts,
            quotes,
            engagement_score: score,
          },
        };
      })
    );
    for (const r of chunkResults) {
      if (r.hadError) syncErrors += 1;
      syncedPosts.push(r.post);
    }
  }

  // 2. Filter post matang (umur >= 24 jam — riset HeVGYmh_hfU: post bisa meledak 67x setelah 24 jam!)
  const maturePosts = syncedPosts.filter((p) => p.ageHours >= 24);
  const evalPool = maturePosts.length > 0 ? maturePosts : syncedPosts;

  const growthSignal = evaluateGrowthSignal(maturePosts);
  const ranked = [...evalPool].sort((a, b) => b.engagement_score - a.engagement_score);
  const winnerCount =
    maturePosts.length >= 3 ? Math.max(1, Math.ceil(maturePosts.length * 0.25)) : 0;
  const winnerIds = new Set([
    ...growthSignal.hitIds,
    ...(growthSignal.hitIds.size === 0 ? ranked.slice(0, winnerCount).map((p) => p.id) : []),
  ]);

  const matureWinIds = maturePosts.filter((p) => winnerIds.has(p.id)).map((p) => p.id);
  const matureLoseIds = maturePosts.filter((p) => !winnerIds.has(p.id)).map((p) => p.id);
  await Promise.all([
    matureWinIds.length > 0
      ? sb.from("threads_auto_posts").update({ is_winner: true }).in("id", matureWinIds)
      : Promise.resolve(),
    matureLoseIds.length > 0
      ? sb.from("threads_auto_posts").update({ is_winner: false }).in("id", matureLoseIds)
      : Promise.resolve(),
  ]);

  // Deteksi shadowban: >= 6 post matang terbaru berturut-turut dengan views <= 5
  const recentMature6 = [...maturePosts]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 6);
  const shadowbanWarning =
    recentMature6.length >= 6 && recentMature6.every((p) => p.views <= 5);

  // Breakdown singkat per pilar & per slot (hanya post matang)
  const pillarStats = new Map<string, { sumViews: number; count: number }>();
  const slotStats = new Map<string, { sumViews: number; count: number }>();
  for (const p of maturePosts) {
    const ps = pillarStats.get(p.pillar) ?? { sumViews: 0, count: 0 };
    ps.sumViews += p.views;
    ps.count += 1;
    pillarStats.set(p.pillar, ps);

    const slotKey = p.slot_label || "other";
    const ss = slotStats.get(slotKey) ?? { sumViews: 0, count: 0 };
    ss.sumViews += p.views;
    ss.count += 1;
    slotStats.set(slotKey, ss);
  }
  const bestPillar = [...pillarStats.entries()]
    .map(([k, v]) => ({ key: k, avg: Math.round(v.sumViews / v.count), count: v.count }))
    .sort((a, b) => b.avg - a.avg)[0];
  const bestSlot = [...slotStats.entries()]
    .map(([k, v]) => ({ key: k, avg: Math.round(v.sumViews / v.count), count: v.count }))
    .sort((a, b) => b.avg - a.avg)[0];

  const avgViews =
    evalPool.length > 0
      ? Number((evalPool.reduce((s, p) => s + p.views, 0) / evalPool.length).toFixed(1))
      : 0;
  const avgEngagement =
    evalPool.length > 0
      ? Number(
          (evalPool.reduce((s, p) => s + p.engagement_score, 0) / evalPool.length).toFixed(2)
        )
      : 0;

  // 3. Tangga KPI: kunci kenaikan HANYA di evaluasi WEEKLY agar 1 post viral tidak bikin KPI melonjak tiap malam!
  const kpiBefore = config.kpi_target_views;
  let kpiAfter = kpiBefore;
  let kpiLevel = config.kpi_level;
  let kpiLeveledUp = false;
  if (periodType === "weekly" && maturePosts.length >= 3 && avgViews >= kpiBefore) {
    kpiAfter = Math.round(kpiBefore * (1 + config.kpi_step_pct / 100));
    kpiLevel += 1;
    kpiLeveledUp = true;
  }

  // 4. Distilasi pola menang & "Jangan Diulang": hanya perbarui saat WEEKLY atau ada hit >= 3x median (anti-amnesia!)
  const shouldRefreshPatterns = periodType === "weekly" || growthSignal.streakActive;
  let winningPatterns = config.winning_patterns_json;
  let avoidPatterns = config.avoid_patterns_json;
  let reportSummary =
    syncedPosts.length === 0
      ? "Belum ada post @catatancompany yang dievaluasi."
      : `Evaluasi ${periodType}: ${syncedPosts.length} post disinkronkan (${maturePosts.length} matang >= 24 jam, rata-rata ${avgViews} views, skor ${avgEngagement}).${kpiLeveledUp ? ` KPI naik level ke ${kpiAfter} views!` : ""}`;

  if (shouldRefreshPatterns && ranked.length >= 2 && process.env.GEMINI_API_KEY) {
    try {
      const topSnippet = ranked
        .slice(0, 5)
        .map(
          (p, i) =>
            `${i + 1}. [${p.source}] [views:${p.views} likes:${p.likes} replies:${p.replies_count} pillar:${p.pillar} slot:${p.slot_label || "-"} pattern:${p.hook_pattern || "-"}] ${p.root_text.replace(/\s+/g, " ").slice(0, 170)}`
        )
        .join("\n");
      const bottomSnippet = [...ranked]
        .reverse()
        .slice(0, 3)
        .map(
          (p, i) =>
            `${i + 1}. [${p.source}] [views:${p.views} pillar:${p.pillar} pattern:${p.hook_pattern || "-"}] ${p.root_text.replace(/\s+/g, " ").slice(0, 140)}`
        )
        .join("\n");

      const evalPrompt = `
Kamu adalah analis pertumbuhan akun Threads @catatancompany.
TOP post matang (umur >= 6 jam, diurutkan dari skor tertinggi):
${topSnippet}

BOTTOM post matang (performa terendah):
${bottomSnippet}

Rata-rata views: ${avgViews} (Target KPI: ${kpiBefore}, ${kpiLeveledUp ? `TERCAPAI -> naik jadi ${kpiAfter}` : "belum tercapai"}).
Pilar terbaik: ${bestPillar ? `${bestPillar.key} (${bestPillar.avg} avg views)` : "-"}.
Jam terbaik: ${bestSlot ? `${bestSlot.key} (${bestSlot.avg} avg views)` : "-"}.

Buat:
1. "winningPatterns": 3-5 pola spesifik yang layak ditiru untuk 80% konten berikutnya (maks 90 karakter per item, bahasa Indonesia santai, TANPA em-dash).
2. "avoidPatterns": 1-3 pola/topik yang sebaiknya JANGAN diulang dulu berdasarkan bottom post (maks 90 karakter per item, TANPA em-dash).
3. "reportSummary": ringkasan evaluasi 2-3 kalimat padat yang memisahkan fakta angka dan saran besok (TANPA em-dash, TANPA markdown bold).

Kembalikan HANYA JSON valid:
{
  "winningPatterns": ["...", "..."],
  "avoidPatterns": ["..."],
  "reportSummary": "..."
}
`.trim();

      const parsed = await callGeminiJson<{
        winningPatterns?: string[];
        avoidPatterns?: string[];
        reportSummary?: string;
      }>(evalPrompt);

      if (Array.isArray(parsed.winningPatterns) && parsed.winningPatterns.length > 0) {
        winningPatterns = parsed.winningPatterns
          .map((x) => safeUnicode(String(x || "")).replace(/\u2014|\u2013/g, ",").trim())
          .filter(Boolean)
          .slice(0, 5);
      }
      if (Array.isArray(parsed.avoidPatterns) && parsed.avoidPatterns.length > 0) {
        avoidPatterns = parsed.avoidPatterns
          .map((x) => safeUnicode(String(x || "")).replace(/\u2014|\u2013/g, ",").trim())
          .filter(Boolean)
          .slice(0, 3);
      }
      if (parsed.reportSummary?.trim()) {
        reportSummary = safeUnicode(parsed.reportSummary)
          .replace(/\u2014|\u2013/g, ",")
          .replace(/\*\*([^*]+)\*\*/g, "$1")
          .trim();
      }
    } catch {
      // Gunakan fallback summary jika Gemini gagal
    }
  }

  const finalReportSummary = growthSignal.signalNote
    ? `${reportSummary}\n\n[Growth Signal] ${growthSignal.signalNote}`
    : reportSummary;

  await sb.from("threads_auto_evaluations").insert({
    period_type: periodType,
    period_date: periodDate,
    posts_count: maturePosts.length,
    avg_views: avgViews,
    avg_engagement: avgEngagement,
    kpi_target_before: kpiBefore,
    kpi_target_after: kpiAfter,
    kpi_leveled_up: kpiLeveledUp,
    followers_count: followersCount,
    shadowban_warning: shadowbanWarning,
    top_winners_json: ranked.slice(0, winnerCount).map((w) => ({
      id: w.id,
      source: w.source,
      views: w.views,
      likes: w.likes,
      replies_count: w.replies_count,
      pillar: w.pillar,
      hook_pattern: w.hook_pattern,
      preview: Array.from(w.root_text).slice(0, 140).join(""),
    })),
    winning_patterns_json: winningPatterns,
    report_summary: finalReportSummary,
  });

  // 5. Auto-reply maks 10 komentar ringan + panen pertanyaan & sentimen audiens -> flywheel konten!
  let autoRepliedCount = 0;
  let replyReadError: string | null = null;
  let replySendErrorsCount = 0;
  let replySendErrorSample: string | null = null;
  const sensitiveAlerts: Array<{ username: string; text: string; postUrl: string }> = [];
  const harvestedQuestions: string[] = [];
  let sentimentSummary = "";
  if (periodType === "daily" && process.env.GEMINI_API_KEY) {
    const threeDaysAgo = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const recentForReplies = syncedPosts
      .filter((p) => new Date(p.created_at).getTime() >= threeDaysAgo && Boolean(p.id))
      .slice(0, 15);
    const dbMap = new Map(
      (posts ?? []).map((r) => [
        String(r.id),
        { rootId: String(r.root_thread_id || ""), permalink: String(r.permalink || "") },
      ])
    );

    const collected = await collectPendingCommentCandidates(
      recentForReplies.map((p) => {
        const meta = dbMap.get(p.id);
        return {
          rootId: meta?.rootId || "",
          postText: p.root_text,
          permalink: meta?.permalink || undefined,
        };
      }),
      { maxCandidates: 10, harvestQuestions: true, maxSensitiveAlerts: 10 }
    );
    replyReadError = collected.readError;
    sensitiveAlerts.push(...collected.sensitiveAlerts);
    harvestedQuestions.push(...collected.harvestedQuestions);
    const sc = collected.sentimentCounts;
    const totalSentiment = sc.supportive + sc.relate + sc.asking + sc.angry_system + sc.critical;
    if (totalSentiment > 0) {
      sentimentSummary = `supportive:${sc.supportive}, relate:${sc.relate}, bertanya:${sc.asking}, marah_sistem:${sc.angry_system}, kritis:${sc.critical}`;
    }
    const candidates = collected.candidates;

    if (candidates.length > 0 && Date.now() - startedAt < 42_000) {
      try {
        const replyPrompt = `
Kamu mengelola akun Threads @catatancompany (HR & Karir, santai & empatik).
Balas komentar audiens berikut secara SINGKAT dan CHILL (1 kalimat santai, maks 160 karakter).
ATURAN:
- Tidak perlu bahas konteks terlalu detail. Cukup beri empati/reaksi hangat yang bikin mereka pengen balas lagi.
- BOLEH pakai 1 emoji relevan (misalnya ketawa 😅/🤣, tangan 🙌/🙏/🤝, atau senyum 😊).
- Bahasa Indonesia ngobrol santai.
- TANPA em-dash/en-dash, TANPA markdown bold/italic.
- TANPA sebut harga, TANPA janji hasil instan, TANPA link jualan.

Komentar:
${candidates.map((c, i) => `${i + 1}. [id:${c.commentId}] @${c.username}: "${c.text}" (pada post: "${c.postText}")`).join("\n")}

Kembalikan HANYA JSON valid:
{ "replies": [{ "commentId": "...", "text": "..." }] }
`.trim();

        const generatedReplies = await callGeminiJson<{
          replies?: Array<{ commentId?: string; text?: string }>;
        }>(replyPrompt);

        const validIds = new Set(candidates.map((c) => c.commentId));
        for (const item of (generatedReplies.replies ?? []).slice(0, 10)) {
          const cid = String(item.commentId || "").trim();
          const txt = safeUnicode(String(item.text || ""))
            .replace(/\u2014|\u2013/g, ",")
            .replace(/\*\*([^*]+)\*\*/g, "$1")
            .trim()
            .slice(0, 200);
          if (!cid || !validIds.has(cid) || !txt) continue;
          try {
            await replyToThreadsComment(cid, txt, "threads_catatancompany");
            autoRepliedCount += 1;
          } catch (err) {
            replySendErrorsCount += 1;
            const msg = err instanceof Error ? err.message : String(err);
            console.error(`[catatancompany] Gagal balas komentar ${cid}:`, msg);
            if (!replySendErrorSample) replySendErrorSample = msg;
          }
        }
      } catch (err) {
        replySendErrorsCount += 1;
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[catatancompany] Gagal generate balasan komentar:", msg);
        if (!replySendErrorSample) replySendErrorSample = msg;
      }
    }
  }

  // Update strategy_notes tanpa menghapus catatan manual pemilik (termasuk pertanyaan audiens yang baru dipanen!)
  const mergedNotes = mergeStrategyNotes(config.strategy_notes, {
    growthNote: growthSignal.signalNote || null,
    audienceQuestions: harvestedQuestions.length > 0 ? harvestedQuestions : null,
  });

  await sb
    .from("threads_auto_config")
    .update({
      kpi_target_views: kpiAfter,
      kpi_level: kpiLevel,
      winning_patterns_json: winningPatterns,
      avoid_patterns_json: avoidPatterns,
      strategy_notes: mergedNotes,
      last_followers_count: followersCount ?? config.last_followers_count,
      last_evaluated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", 1);

  // 6. Usulan KPI Naik Kelas (khusus evaluasi bulanan: jika 3 evaluasi mingguan terakhir tercapai)
  let kpiUpgradeProposal: string | null = null;
  if (periodType === "monthly") {
    const { data: recentWeeks } = await sb
      .from("threads_auto_evaluations")
      .select("avg_views, kpi_target_before, kpi_leveled_up")
      .eq("period_type", "weekly")
      .order("created_at", { ascending: false })
      .limit(3);

    if (
      recentWeeks &&
      recentWeeks.length >= 3 &&
      recentWeeks.every(
        (w) => Boolean(w.kpi_leveled_up) || Number(w.avg_views ?? 0) >= Number(w.kpi_target_before ?? 0)
      )
    ) {
      kpiUpgradeProposal =
        "Target views stabil tercapai 3 minggu berturut-turut! Usulan AI (menunggu persetujuanmu): mulai tambahkan KPI naik kelas ke followers baru, klik link bio, atau leads coaching/training.";
    }
  }

  const { data: recentEvalHistory } = await sb
    .from("threads_auto_evaluations")
    .select("followers_count, created_at")
    .eq("period_type", "daily")
    .order("created_at", { ascending: false })
    .limit(15);

  const velocity = evaluateFollowerVelocity(
    followersCount,
    (recentEvalHistory ?? []) as Array<{ followers_count: number | null; created_at: string }>
  );

  const followerDiff =
    followersCount !== null && config.last_followers_count !== null
      ? followersCount - config.last_followers_count
      : null;

  const hotPosts = syncedPosts
    .filter((p) => growthSignal.hitIds.has(p.id))
    .slice(0, 3)
    .map((p) => {
      const link = (posts ?? []).find((r) => String(r.id) === p.id)?.permalink || "-";
      return `- ${p.views} views (${p.replies_count} reply): "${p.root_text.replace(/\s+/g, " ").slice(0, 90)}" (${link})`;
    });

  const topViewsPost = [...maturePosts].sort((a, b) => b.views - a.views)[0] ?? null;
  const outlierMultiple =
    topViewsPost && followersCount && followersCount > 0
      ? Number((topViewsPost.views / followersCount).toFixed(1))
      : null;

  // Diagnostik Hal 02: balasan tinggi tapi views tertahan = cek potensi nada kesal / rage-bait
  const rageBaitSuspects = maturePosts
    .filter(
      (p) =>
        p.replies_count >= 5 &&
        p.views < Math.max(500, growthSignal.medianViews || 0) &&
        p.views > 0 &&
        p.replies_count / p.views >= 0.025
    )
    .slice(0, 2);

  const tgLines = [
    ...(shadowbanWarning
      ? ["PERINGATAN SHADOWBAN: >= 6 post berturut-turut (umur >= 24 jam) views <= 5!", ""]
      : []),
    `Laporan ${periodType.toUpperCase()} @catatancompany (${periodDate})`,
    `Post dicek: ${syncedPosts.length} (matang >=24 jam: ${maturePosts.length}${manualSyncedCount > 0 ? `, +${manualSyncedCount} manual baru` : ""})`,
    `Avg Views: ${avgViews} | Avg Skor: ${avgEngagement}${
      outlierMultiple !== null && topViewsPost
        ? ` | Top Outlier: ${outlierMultiple}x followers (${topViewsPost.views} views)`
        : ""
    }`,
    ...(rageBaitSuspects.length > 0
      ? [
          `Cek Nada/Rage-Bait (${rageBaitSuspects.length} post reply tinggi tapi views tertahan): ${rageBaitSuspects
            .map((p) => `"${p.root_text.replace(/\s+/g, " ").slice(0, 48)}" (${p.replies_count}r/${p.views}v)`)
            .join("; ")}`,
        ]
      : []),
    ...(growthSignal.signalNote ? [`Growth Signal: ${growthSignal.signalNote}`] : []),
    ...(followersCount !== null
      ? [
          `Followers: ${followersCount}${
            followerDiff !== null ? ` (${followerDiff >= 0 ? "+" : ""}${followerDiff})` : ""
          }`,
        ]
      : []),
    ...(velocity.dailyVelocity !== null
      ? [
          `Velocity: ${velocity.dailyVelocity >= 0 ? "+" : ""}${velocity.dailyVelocity}/hari | Fase: ${velocity.phase} | Proyeksi 30h konservatif (-80%): ${velocity.conservative30dProjection}`,
        ]
      : []),
    kpiLeveledUp
      ? `KPI NAIK LEVEL: ${kpiBefore} -> ${kpiAfter} views (Level ${kpiLevel})`
      : `Target KPI: ${kpiAfter} views (Level ${kpiLevel})`,
    ...(bestPillar ? [`Pilar Terbaik: ${bestPillar.key} (${bestPillar.avg} avg views)`] : []),
    ...(bestSlot ? [`Jam Terbaik: ${bestSlot.key} (${bestSlot.avg} avg views)`] : []),
    ...(sentimentSummary ? [`Sentimen Komentar: ${sentimentSummary}`] : []),
    ...(autoRepliedCount > 0 ? [`Auto-Reply Komentar: ${autoRepliedCount} balasan terkirim`] : []),
    ...(replyReadError ? [`PERINGATAN BACA KOMENTAR: ${replyReadError}`] : []),
    ...(replySendErrorsCount > 0
      ? [`PERINGATAN KIRIM BALASAN (${replySendErrorsCount}): ${replySendErrorSample || "Gagal kirim reply"}`]
      : []),
    "",
    `Ringkasan:\n${reportSummary}`,
  ];
  if (hotPosts.length > 0) {
    tgLines.push(
      "",
      "HOT POST >= 3x MEDIAN (momen bagus balas komentar / arahkan link bio atau careerclarity-app.vercel.app):",
      ...hotPosts
    );
  }
  if (harvestedQuestions.length > 0) {
    tgLines.push(
      "",
      "Ide dari Komentar Audiens (masuk otomatis ke catatan strategi):",
      ...harvestedQuestions.map((q) => `- "${q}"`)
    );
  }
  if (winningPatterns.length > 0) {
    tgLines.push("", "Pola Menang (80%):", ...winningPatterns.map((p) => `- ${p}`));
  }
  if (avoidPatterns.length > 0) {
    tgLines.push("", "Jangan Diulang:", ...avoidPatterns.map((p) => `- ${p}`));
  }
  if (sensitiveAlerts.length > 0) {
    tgLines.push(
      "",
      `KOMENTAR SENSITIF / LEADS (balas manual, ${sensitiveAlerts.length}):`,
      ...sensitiveAlerts.map((a) => `- @${a.username}: "${a.text}" (${a.postUrl})`)
    );
  }
  if (kpiUpgradeProposal) {
    tgLines.push("", "USULAN KPI NAIK KELAS:", kpiUpgradeProposal);
  }
  const telegram = await sendTelegramReport(tgLines.join("\n"));

  return {
    ok: true,
    periodType,
    periodDate,
    postsCount: syncedPosts.length,
    maturePostsCount: maturePosts.length,
    manualSyncedCount,
    followersCount,
    shadowbanWarning,
    syncErrors,
    avgViews,
    avgEngagement,
    kpiBefore,
    kpiAfter,
    kpiLevel,
    kpiLeveledUp,
    winnerCount,
    outlierMultiple,
    rageBaitSuspectsCount: rageBaitSuspects.length,
    autoRepliedCount,
    replyReadError,
    replySendErrorsCount,
    sensitiveAlertsCount: sensitiveAlerts.length,
    kpiUpgradeProposal,
    winningPatterns,
    avoidPatterns,
    reportSummary,
    telegram,
  };
}
