export type MonographSlideLayout = "cover" | "insight" | "callout" | "checklist" | "closing";

export interface MonographSlide {
  index: number;
  total: number;
  layout: MonographSlideLayout;
  kicker: string;
  title: string;
  body: string;
  items?: string[];
  footnote?: string;
}

function safeTrim(text: string, maxChars: number): string {
  const chars = Array.from(text.replace(/\s+/g, " ").trim());
  if (chars.length <= maxChars) return chars.join("");
  return `${chars.slice(0, Math.max(1, maxChars - 1)).join("").trim()}...`;
}

function stripUrlsAndPromo(text: string): string {
  return text
    .split("\n")
    .filter((line) => !/https?:\/\//i.test(line) && !/careerclarity|career coach ai|link bio/i.test(line))
    .join("\n")
    .replace(/\u2014|\u2013/g, ",")
    .trim();
}

export function resolveTopicLabel(topicTag: string | null | undefined, pillar: string | null | undefined): string {
  const clean = String(topicTag || "").trim();
  if (clean) return clean;
  if (pillar === "bocoran_hr") return "HR Indonesia";
  if (pillar === "leadership_tim") return "Leadership";
  if (pillar === "tips_karir_cv") return "Tips Karir";
  if (pillar === "info_loker") return "Info Loker";
  return "Dunia Kerja";
}

function splitIntoSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);
}

/**
 * Bangun 4-6 slide Monograf Editorial (potret 4:5) secara deterministik dari 1 post Threads.
 * Tidak memakai URL eksternal / promo produk di dalam gambar (aman untuk fase grow-first).
 */
export function buildMonographSlides(post: {
  root_text: string;
  replies_json?: unknown;
  topic_tag?: string | null;
  pillar?: string | null;
}): MonographSlide[] {
  const topicLabel = resolveTopicLabel(post.topic_tag, post.pillar);
  const cleanRoot = stripUrlsAndPromo(String(post.root_text || ""));
  const rootParas = cleanRoot
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 8);

  const rawReplies = Array.isArray(post.replies_json) ? post.replies_json : [];
  const replyParas = rawReplies
    .map((r) => stripUrlsAndPromo(String(r || "")))
    .flatMap((r) => r.split(/\n{2,}/))
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter((p) => p.length >= 16);

  const coverTitle = safeTrim(rootParas[0] || cleanRoot || "Catatan Dunia Kerja", 125);
  const contentBlocks = [...rootParas.slice(1), ...replyParas];

  // Jika paragraf sedikit, pecah kalimat agar carousel tetap padat minimal 4 slide (cover + 2 isi + penutup)
  let middleChunks = contentBlocks.slice(0, 4);
  if (middleChunks.length < 2) {
    const sentences = splitIntoSentences(cleanRoot);
    if (sentences.length >= 3) {
      middleChunks = sentences.slice(1, 5);
    }
  }
  if (middleChunks.length === 0) {
    middleChunks = [
      "Masalah di dunia kerja sering terlihat sepele di permukaan, tapi berdampak besar ke energi dan arah karirmu.",
      "Biasakan cek ulang situasinya secara tenang sebelum mengambil keputusan penting soal kerjaan atau kantor.",
    ];
  }

  // Ambil maks 4 slide tengah supaya total carousel 4-6 slide (ideal untuk dwell time & bookmark)
  const cappedMiddle = middleChunks.slice(0, 4);
  const middleTitles = ["Realita di Lapangan", "Kenapa Ini Terjadi", "Sudut Pandang Baru", "Langkah Praktis"];
  const middleKickers = ["01 · KONTEKS", "02 · POLA", "03 · PERSPEKTIF", "04 · PRAKTIK"];

  const slides: Omit<MonographSlide, "total">[] = [
    {
      index: 0,
      layout: "cover",
      kicker: `MONOGRAF · ${topicLabel.toUpperCase()}`,
      title: coverTitle,
      body: safeTrim(
        cappedMiddle[0] && cappedMiddle.length > 2
          ? `Bedah singkat seputar ${topicLabel.toLowerCase()} yang sering terjadi di kantor.`
          : "Catatan praktis dunia kerja buat disimpan dan dibuka lagi saat kamu butuh.",
        110
      ),
      footnote: "Geser untuk baca sampai selesai ->",
    },
  ];

  cappedMiddle.forEach((chunk, idx) => {
    const sentences = splitIntoSentences(chunk);
    const isChecklist = sentences.length >= 3 || /\n\d+[.)]/.test(chunk);
    const layout: MonographSlideLayout = isChecklist
      ? "checklist"
      : idx % 2 === 0
      ? "insight"
      : "callout";

    slides.push({
      index: idx + 1,
      layout,
      kicker: middleKickers[idx] || `0${idx + 1} · POIN`,
      title: middleTitles[idx] || "Catatan Penting",
      body: safeTrim(chunk, 300),
      items: isChecklist ? sentences.slice(0, 3).map((s) => safeTrim(s, 120)) : undefined,
      footnote:
        idx === cappedMiddle.length - 1
          ? "Satu catatan kecil yang layak diingat."
          : "Geser untuk poin berikutnya ->",
    });
  });

  // Slide penutup: ringkasan yang layak di-bookmark
  const closingItems = cappedMiddle.slice(0, 3).map((c) => safeTrim(c, 86));
  slides.push({
    index: slides.length,
    layout: "closing",
    kicker: "RINGKASAN · SIMPAN",
    title: "Poin Utama untuk Diingat",
    body: "Simpan monograf ini biar gampang dibuka lagi waktu kamu menghadapi situasi serupa di kantor.",
    items: closingItems,
    footnote: "Ikuti @catatancompany untuk catatan karir berikutnya.",
  });

  const total = slides.length;
  return slides.map((s) => ({ ...s, total }));
}

export function buildMonographCaption(post: {
  root_text: string;
  topic_tag?: string | null;
  pillar?: string | null;
}): string {
  const cleanRoot = stripUrlsAndPromo(String(post.root_text || ""));
  const firstLine = cleanRoot.split(/\n{2,}/)[0] || cleanRoot;
  // Caption pendek bergaya Arketipe A (judul 5-7 kata + 1 baris ajakan simpan)
  const shortTitle = firstLine
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .slice(0, 7)
    .join(" ");
  const topicLabel = resolveTopicLabel(post.topic_tag, post.pillar);
  const caption = [
    shortTitle,
    "",
    `Bedah singkat ${topicLabel.toLowerCase()}. Simpan biar gampang dibuka lagi pas butuh.`,
    "",
    "#catatancompany #karirindonesia #duniakerja #hrindonesia #tipskarir",
  ].join("\n");
  return Array.from(caption).slice(0, 2150).join("");
}
