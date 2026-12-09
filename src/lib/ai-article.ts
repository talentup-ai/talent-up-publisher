import type { ArticleDraft } from "./types";

const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-flash-latest",
  "gemini-3.1-flash-lite",
];
const DEPRECATED_MODELS = new Set(["gemini-2.5-flash", "gemini-2.5-flash-lite"]);
const INLINE_LIMIT_BYTES = 18 * 1024 * 1024; // 18 MB

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadToGeminiFilesApi(
  apiKey: string,
  buffer: Buffer,
  mimeType: string,
  displayName: string
): Promise<{ fileUri: string; fileName: string }> {
  // 1. Start resumable upload
  const initRes = await fetch(
    `https://generativelanguage.googleapis.com/upload/v1beta/files?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(buffer.byteLength),
        "X-Goog-Upload-Header-Content-Type": mimeType,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: displayName } }),
    }
  );

  const uploadUrl = initRes.headers.get("x-goog-upload-url");
  if (!initRes.ok || !uploadUrl) {
    throw new Error(`Gemini Files API init gagal (${initRes.status}).`);
  }

  // 2. Upload bytes
  const putRes = await fetch(uploadUrl, {
    method: "POST",
    headers: {
      "Content-Length": String(buffer.byteLength),
      "X-Goog-Upload-Offset": "0",
      "X-Goog-Upload-Command": "upload, finalize",
    },
    body: new Uint8Array(buffer),
  });

  const putData = (await putRes.json()) as {
    file?: { name: string; uri: string; state?: string };
    error?: { message?: string };
  };
  if (!putRes.ok || !putData.file?.uri || !putData.file?.name) {
    throw new Error(`Gemini Files API upload gagal: ${putData.error?.message || putRes.statusText}`);
  }

  const fileName = putData.file.name;
  const fileUri = putData.file.uri;

  // 3. Poll until ACTIVE
  let state = putData.file.state;
  for (let i = 0; i < 15 && state === "PROCESSING"; i++) {
    await sleep(3000);
    const checkRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/${fileName}?key=${encodeURIComponent(apiKey)}`
    );
    const checkData = (await checkRes.json()) as { state?: string };
    state = checkData.state;
  }

  if (state === "FAILED") {
    throw new Error("Gemini gagal memproses file video.");
  }

  return { fileUri, fileName };
}

export async function generateArticleFromVideo(params: {
  videoUrl: string;
  caption: string;
  fileName?: string;
}): Promise<ArticleDraft> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY belum diisi. Buat API key gratis di Google AI Studio (aistudio.google.com) lalu masukkan ke .env / Vercel."
    );
  }

  const envModel = process.env.GEMINI_MODEL?.trim();
  const candidateModels = [
    ...(envModel && !DEPRECATED_MODELS.has(envModel) ? [envModel] : []),
    ...FALLBACK_GEMINI_MODELS,
  ].filter((m, idx, arr) => arr.indexOf(m) === idx);

  // Unduh video dari Supabase Storage agar Gemini bisa langsung mendengar audio & melihat visualnya
  const videoRes = await fetch(params.videoUrl);
  if (!videoRes.ok) {
    throw new Error(`Gagal mengunduh video untuk dianalisis AI (HTTP ${videoRes.status}).`);
  }
  const mimeType = videoRes.headers.get("content-type")?.split(";")[0] || "video/mp4";
  const videoBuffer = Buffer.from(await videoRes.arrayBuffer());

  let uploadedGeminiFileName: string | null = null;
  let mediaPart: Record<string, unknown>;

  if (videoBuffer.byteLength <= INLINE_LIMIT_BYTES) {
    mediaPart = {
      inline_data: {
        mime_type: mimeType,
        data: videoBuffer.toString("base64"),
      },
    };
  } else {
    const uploaded = await uploadToGeminiFilesApi(
      apiKey,
      videoBuffer,
      mimeType,
      params.fileName || "video.mp4"
    );
    uploadedGeminiFileName = uploaded.fileName;
    mediaPart = {
      file_data: {
        mime_type: mimeType,
        file_uri: uploaded.fileUri,
      },
    };
  }

  const prompt = `Kamu adalah editor SEO & GEO untuk website portofolio resmi Nugroho Amdal, S.S., CI. (https://nugrohoamdalportfolio.dpdns.org/) — praktisi Global HR, HR Tech Workflow Architect, Career Coach, dan founder program Talent Up.

Tonton dan dengarkan seluruh isi video ini (audio, ucapan, teks di layar) beserta caption berikut:
---
CAPTION VIDEO:
${params.caption || "(tidak ada caption tambahan)"}
---

Tugasmu: ubah isi video tersebut menjadi artikel SEO & GEO terstruktur dalam **Bahasa Indonesia yang natural, tajam, praktikal, dan tidak kaku** (hindari bahasa AI klise seperti "Di era digital saat ini...", "Sebagai kesimpulan...", atau kalimat berbunga-bunga).
ATURAN KETAT:
- JANGAN mengarang fakta, statistik, studi kasus, atau angka yang tidak disebutkan di dalam video atau caption.
- Fokus pada substansi nyata yang disampaikan di video.

Kembalikan HANYA JSON valid dengan skema persis berikut:
{
  "title": "Judul SEO jelas & menarik (50-68 karakter)",
  "slug": "url-friendly-lowercase-kebab-case-dari-judul",
  "summary": "Ringkasan padat TL;DR (2-3 kalimat, answer-first) yang langsung menjawab inti pertanyaan pembaca agar mudah dikutip Google AI Overviews, ChatGPT, Gemini, dan Perplexity.",
  "content_markdown": "Isi artikel lengkap dalam Markdown (gunakan ## subjudul, poin-poin praktis, kutipan penting dengan >, dan langkah konkret berdasarkan isi video).",
  "faqs": [
    { "question": "Pertanyaan nyata audiens 1?", "answer": "Jawaban ringkas dan faktual." },
    { "question": "Pertanyaan nyata audiens 2?", "answer": "Jawaban ringkas dan faktual." },
    { "question": "Pertanyaan nyata audiens 3?", "answer": "Jawaban ringkas dan faktual." }
  ],
  "tags": ["Career", "Talent Up", "HR Tech"]
}

Ketentuan tambahan:
- faqs wajib berisi 3 sampai 4 pasang pertanyaan & jawaban relevan.
- tags wajib berisi 3 sampai 5 tag relevan (prioritaskan tag yang cocok dari: "Career", "Talent Up", "Remote Work", "HR Tech", "AI Tools", "Interview", "CV", "Leadership", "LinkedIn").`;

  try {
    let genData: {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    } = {};
    let lastError = "Gemini generateContent gagal.";
    let succeeded = false;

    for (const model of candidateModels) {
      const genRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [mediaPart, { text: prompt }],
              },
            ],
            generationConfig: {
              temperature: 0.4,
              responseMimeType: "application/json",
            },
          }),
        }
      );

      genData = (await genRes.json().catch(() => ({}))) as typeof genData;
      if (genRes.ok) {
        succeeded = true;
        break;
      }

      lastError = `Gemini (${model}) gagal (${genRes.status}): ${
        genData.error?.message || genRes.statusText
      }`;
      // Coba model fallback berikutnya jika 404/503/429
      if (genRes.status !== 404 && genRes.status !== 503 && genRes.status !== 429) {
        break;
      }
    }

    if (!succeeded) {
      throw new Error(lastError);
    }

    const rawText = genData.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!rawText) {
      throw new Error("Gemini tidak mengembalikan teks artikel.");
    }

    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned) as Partial<ArticleDraft>;

    const title = String(parsed.title || "").trim();
    if (!title) {
      throw new Error("Artikel hasil AI tidak memiliki judul.");
    }

    const slug = slugify(parsed.slug || title) || `artikel-${Date.now()}`;
    const summary = String(parsed.summary || "").trim();
    const content_markdown = String(parsed.content_markdown || "").trim();
    const faqs = Array.isArray(parsed.faqs)
      ? parsed.faqs
          .filter((f) => f && f.question && f.answer)
          .map((f) => ({ question: String(f.question).trim(), answer: String(f.answer).trim() }))
      : [];
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
      : ["Career", "Talent Up"];

    return {
      title,
      slug,
      summary,
      content_markdown,
      faqs,
      tags: tags.length > 0 ? tags : ["Career", "Talent Up"],
    };
  } finally {
    if (uploadedGeminiFileName) {
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/${uploadedGeminiFileName}?key=${encodeURIComponent(
          apiKey
        )}`,
        { method: "DELETE" }
      ).catch(() => {});
    }
  }
}
