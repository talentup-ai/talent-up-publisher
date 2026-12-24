import { getSupabaseAdmin } from "@/lib/supabase";

export type DigestCtaMode = "organic" | "soft_sell";

export interface NewsCandidate {
  title: string;
  link: string;
  pubDate?: string;
  source?: string;
}

export interface GeneratedDigest {
  rootHook: string;
  replies: string[];
  usedFallbackEvergreen: boolean;
}

const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite",
];
const DEPRECATED_MODELS = new Set(["gemini-2.5-flash", "gemini-2.5-flash-lite"]);

const RSS_QUERIES = [
  "karir OR rekrutmen OR lowongan kerja OR interview kerja Indonesia",
  "UU Ketenagakerjaan OR aturan cuti OR libur nasional 2027 OR UMP OR UMR",
  "AI dunia kerja OR PHK OR pekerja Indonesia OR remote work",
];

function safeUnicode(input: string): string {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const s = input as any;
  if (typeof s.toWellFormed === "function") {
    return s.toWellFormed();
  }
  return input.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function sanitizeThreadsText(raw: string, maxChars = 485): string {
  const cleaned = safeUnicode(raw)
    .replace(/\u2014|\u2013/g, ",") // zero em-dash / en-dash
    .replace(/\*\*([^*]+)\*\*/g, "$1") // strip markdown bold
    .replace(/__([^_]+)__/g, "$1")
    .trim();
  const chars = Array.from(cleaned);
  if (chars.length <= maxChars) return cleaned;
  return `${chars.slice(0, maxChars - 1).join("").trim()}…`;
}

/**
 * Gabungkan 1 hook + 4-5 reply JustInCareer menjadi 1 post LinkedIn utuh,
 * sekaligus mengganti keyword "thread"/"threads" menjadi "LinkedIn".
 */
export function formatDigestForLinkedIn(rootHook: string, replies: string[]): string {
  const combined = [rootHook, ...replies]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");

  const adapted = safeUnicode(combined)
    .replace(/\bthreads?\b/gi, "LinkedIn")
    .trim();

  const chars = Array.from(adapted);
  if (chars.length <= 2950) return adapted;
  return `${chars.slice(0, 2949).join("").trim()}…`;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .trim();
}

function extractTag(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeXmlEntities(match[1]) : "";
}

function normalizeTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\s+-\s+[^-]+$/, "") // hapus nama media di akhir judul Google News
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function getJakartaDateString(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Siklus 2 hari organik diskusi : 1 hari soft-selling Career Coach AI.
 */
export async function determineCtaMode(): Promise<DigestCtaMode> {
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from("threads_daily_digests")
    .select("cta_mode")
    .eq("status", "published")
    .order("digest_date", { ascending: false })
    .limit(2);

  if (data && data.length === 2 && data.every((row) => row.cta_mode === "organic")) {
    return "soft_sell";
  }
  return "organic";
}

export async function fetchCareerNewsCandidates(): Promise<NewsCandidate[]> {
  const sb = getSupabaseAdmin();
  const sinceDate = new Date(Date.now() - 21 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const { data: recentDigests } = await sb
    .from("threads_daily_digests")
    .select("source_links, source_titles")
    .gte("digest_date", sinceDate);

  const seenLinks = new Set<string>();
  const seenTitles = new Set<string>();
  for (const row of recentDigests ?? []) {
    for (const l of (row.source_links as string[] | null) ?? []) {
      seenLinks.add(l);
    }
    for (const t of (row.source_titles as string[] | null) ?? []) {
      seenTitles.add(normalizeTitle(t));
    }
  }

  const allItems: NewsCandidate[] = [];
  const results = await Promise.allSettled(
    RSS_QUERIES.map(async (q) => {
      const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
        `${q} when:3d`
      )}&hl=id&gl=ID&ceid=ID:id`;
      const res = await fetch(url, {
        headers: { "User-Agent": "TalentUpContentHub/1.0" },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return [];
      const xml = await res.text();
      const itemBlocks = xml.match(/<item>[\s\S]*?<\/item>/gi) ?? [];
      return itemBlocks.slice(0, 6).map((block) => ({
        title: extractTag(block, "title"),
        link: extractTag(block, "link"),
        pubDate: extractTag(block, "pubDate"),
        source: extractTag(block, "source"),
      }));
    })
  );

  for (const res of results) {
    if (res.status !== "fulfilled") continue;
    for (const item of res.value) {
      if (!item.title || !item.link) continue;
      const norm = normalizeTitle(item.title);
      if (seenLinks.has(item.link) || seenTitles.has(norm)) continue;
      seenLinks.add(item.link);
      seenTitles.add(norm);
      allItems.push(item);
    }
  }

  return allItems.slice(0, 10);
}

function buildDigestPrompt(params: {
  todayLabel: string;
  candidates: NewsCandidate[];
  ctaMode: DigestCtaMode;
}): string {
  const hasNews = params.candidates.length > 0;
  const newsBlock = hasNews
    ? params.candidates
        .map((c, i) => `${i + 1}. ${c.title}${c.source ? ` (${c.source})` : ""}`)
        .join("\n")
    : "Tidak ada berita RSS baru hari ini. Buat 4-5 insight evergreen seputar karir, regulasi kerja/cuti, CV/interview, dan perkembangan AI untuk pekerja Indonesia.";

  const ctaInstruction =
    params.ctaMode === "soft_sell"
      ? `MODUS HARI INI: SOFT-SELLING HALUS (2:1 cycle).
- Sisipkan tool gratis Career Coach AI (https://careerclarity-app.vercel.app/) secara SANGAT HALUS di poin ke-3 atau ke-4 (yang paling nyambung dengan CV, interview, skill gap, atau kebingungan karir).
- Jangan terasa seperti iklan atau jualan! Ajak warga Threads sekadar coba/intip gratis (bukan beli), misalnya: "Buat yang lagi ngerapihin CV atau latihan interview biar ga nebak-nebak sendirian, iseng aja cobain https://careerclarity-app.vercel.app/ buat cek kesiapanmu."
- CTA penutup WAJIB DIGABUNG di baris akhir reply TERAKHIR (JANGAN buat reply terpisah khusus CTA).`
      : `MODUS HARI INI: 100% ORGANIK DISKUSI (TANPA LINK).
- JANGAN sertakan link apa pun.
- CTA penutup WAJIB DIGABUNG di baris akhir reply TERAKHIR (JANGAN buat reply terpisah khusus CTA).`;

  return `Kamu adalah kreator karir Indonesia di platform Threads yang dikenal dengan rubrik harian jam 3 sore (15.00 WIB) bernama "JustInCareer".
Hari ini: ${params.todayLabel}.

SUMBER INFORMASI (prioritaskan berita terbaru dari malam/hari sebelumnya hingga pagi dan siang hari ini sebelum jam 15.00 WIB):
${newsBlock}

TUGAS:
Buat 1 utas Threads terstruktur per-reply dalam format JSON valid:
{
  "rootHook": "...",
  "replies": ["...", "...", "...", "..."]
}

ATURAN WAJIB:
1. "rootHook":
   - Maksimal 280 karakter.
   - WAJIB diawali "JustInCareer:" diikuti jumlah poin & konteks tren/topik hari ini yang wajib warga threads tahu, lalu tutup dengan ajakan santai seperti "cus kita bahas." (JANGAN pakai kata kaku seperti "simak ringkasannya").
   - Contoh pola: "JustInCareer: 4 info penting karir dan dunia kerja hari ini yang wajib warga threads tahu. Dari waspada hoaks loker sampai tren AI, cus kita bahas."
2. "replies":
   - Berisi tepat 4 atau 5 reply (masing-masing 1 poin berita/insight). JANGAN tambah reply terpisah untuk CTA.
   - WAJIB awali setiap reply dengan nomor urut yang jelas ("1. ", "2. ", "3. ", "4. ", dst) agar pembaca tahu sudah sampai berita ke berapa.
   - Setiap reply maksimal 460 karakter (WAJIB di bawah 490 karakter!).
   - Prioritaskan berita yang berdampak luas untuk pekerja/pencari kerja secara nasional (regulasi, WFA/cuti, penipuan loker, tren HR/AI, gaji/UMP). Hindari lowongan spesifik 1 kampus/daerah kecil jika masih ada berita nasional.
   - Gaya bahasa santai ala warga Threads Indonesia (ATURAN DIKSI PATEN):
     * Gunakan "jobseeker" (JANGAN "pencari kerja").
     * Gunakan "info dari sosmed" (JANGAN "pesan singkat").
     * Gunakan "in this economy" saat membahas peluang/gaji/kerjaan (JANGAN "peluang ini").
     * Gunakan "cus kita bahas" (JANGAN "simak ringkasannya").
     * Pakai gaya ngobrol: "Buat para jobseeker.", "Ada info buat...", "Kabar penting buat pekerja.", "ngga/ga", "lumayan", "udah", "biar". Tidak kaku seperti pembaca berita.
   - Jika ada poin bertema fakta/survei/opini menarik, boleh tutup poin tersebut dengan pancingan singkat seperti "Setuju ngga warga threads?".
3. ATURAN CTA DI REPLY TERAKHIR (WAJIB):
   - Gabungkan CTA langsung di baris baru pada reply terakhir (contoh: setelah isi poin ke-4, langsung sambung 1 pertanyaan singkat di bawahnya seperti "Kantor kalian dapet WFA ngga?").
   - DILARANG KERAS memakai kata "komen", "komentar", "share", "bagikan", atau "tag" secara eksplisit!
   - Gunakan trik copywriting pemancing diskusi alami: tanya pengalaman nyata mereka, posisi mereka ("Kalian tim yang... atau...?"), atau minta pendapat singkat ("Di tempat kalian udah jalan belum?").
4. LARANGAN FORMAT:
   - DILARANG memakai em-dash (\u2014) atau en-dash (\u2013) di mana pun. Pakai koma atau titik.
   - DILARANG memakai format Markdown (**bold**, *italic*, atau # heading). Plain text saja.
   - DILARANG memakai frasa klise AI ("Di era yang serba cepat ini", "Buka potensimu", "Game-changer", "Solusi terbaik") dan emoji berlebihan (0 emoji lebih bersih).
5. ${ctaInstruction}

Kembalikan HANYA JSON valid tanpa teks lain di luar JSON.`;
}

export async function generateDailyThreadsDigest(params: {
  candidates: NewsCandidate[];
  ctaMode: DigestCtaMode;
  todayLabel: string;
}): Promise<GeneratedDigest> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY belum diisi.");
  }

  const envModel = process.env.GEMINI_MODEL?.trim();
  const candidateModels = [
    ...(envModel && !DEPRECATED_MODELS.has(envModel) ? [envModel] : []),
    ...FALLBACK_GEMINI_MODELS,
  ].filter((m, idx, arr) => arr.indexOf(m) === idx);

  const prompt = buildDigestPrompt(params);
  let lastError = "Gagal menghasilkan utas Threads.";

  for (const model of candidateModels) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      lastError = data.error?.message || `Gemini HTTP ${res.status}`;
      continue;
    }

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      lastError = "Respons Gemini kosong.";
      continue;
    }

    try {
      const cleanedJson = rawText
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      const parsed = JSON.parse(cleanedJson) as {
        rootHook?: string;
        replies?: string[];
      };

      const rootHook = sanitizeThreadsText(parsed.rootHook || "", 450);
      const replies = (parsed.replies ?? [])
        .map((r) => sanitizeThreadsText(String(r), 485))
        .filter(Boolean);

      if (!rootHook || replies.length < 2) {
        lastError = "Format JSON Gemini tidak lengkap.";
        continue;
      }

      return {
        rootHook,
        replies,
        usedFallbackEvergreen: params.candidates.length === 0,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : "Gagal parse JSON Gemini.";
    }
  }

  throw new Error(lastError);
}
