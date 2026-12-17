"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AtSign,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Send,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import { splitIntoThreadChunks } from "@/lib/threads-utils";
import type { MediaItem, Platform } from "@/lib/types";
import { getPlatformLabel, IMAGE_PLATFORMS } from "@/lib/types";
import { CalendarView } from "@/components/CalendarView";
import { applyFormatToTextarea, TextFormatToolbar } from "@/components/TextFormatToolbar";

const MAX_SLIDES = 10;

interface SlideItem {
  slideId: string;
  previewUrl: string;
  fileName: string;
  fileSizeBytes: number;
  uploading: boolean;
  error?: string;
  r2Key?: string;
  publicUrl?: string;
}

interface ImageDraft {
  localId: string;
  slides: SlideItem[];
  caption: string;
  igCollabUsername: string;
  threadsOverride: string;
  showThreadsPreview: boolean;
  scheduledLocal: string;
  platforms: Platform[];
  autoReplyEnabled: boolean;
  autoReplyKeywords: string;
  autoReplyCommentText: string;
  autoReplyDmText: string;
}

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function defaultScheduleDate(offsetDays = 0): string {
  const d = new Date(Date.now() + 60 * 60 * 1000 + offsetDays * 24 * 60 * 60 * 1000);
  d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  return toLocalDateTimeInput(d);
}

function createEmptyDraft(offsetDays = 0): ImageDraft {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    slides: [],
    caption: "",
    igCollabUsername: "",
    threadsOverride: "",
    showThreadsPreview: false,
    scheduledLocal: defaultScheduleDate(offsetDays),
    platforms: ["instagram", "facebook", "linkedin", "threads"],
    autoReplyEnabled: false,
    autoReplyKeywords: "",
    autoReplyCommentText: "",
    autoReplyDmText: "",
  };
}

export function ImagePostUploader() {
  const topFileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [drafts, setDrafts] = useState<ImageDraft[]>([]);
  const [topDragging, setTopDragging] = useState(false);
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function updateDraft(localId: string, updater: (d: ImageDraft) => ImageDraft) {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? updater(d) : d)));
  }

  function removeDraft(localId: string) {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localId);
      target?.slides.forEach((s) => URL.revokeObjectURL(s.previewUrl));
      return prev.filter((d) => d.localId !== localId);
    });
  }

  function togglePlatform(localId: string, platform: Platform) {
    updateDraft(localId, (d) => {
      const exists = d.platforms.includes(platform);
      const next = exists
        ? d.platforms.filter((p) => p !== platform)
        : [...d.platforms, platform];
      return { ...d, platforms: next };
    });
  }

  function autoStaggerDays() {
    if (drafts.length < 2) return;
    const baseDate = new Date(drafts[0].scheduledLocal);
    if (Number.isNaN(baseDate.getTime())) return;
    setDrafts((prev) =>
      prev.map((d, idx) => ({
        ...d,
        scheduledLocal: toLocalDateTimeInput(
          new Date(baseDate.getTime() + idx * 24 * 60 * 60 * 1000)
        ),
      }))
    );
  }

  async function uploadSingleSlide(localId: string, slideId: string, file: File) {
    try {
      const presignRes = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type }),
      });
      const presign = (await presignRes.json()) as {
        uploadUrl?: string;
        key?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!presignRes.ok || !presign.uploadUrl || !presign.key || !presign.publicUrl) {
        throw new Error(presign.error || "Gagal mendapatkan URL upload gambar.");
      }

      const putRes = await fetch(presign.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!putRes.ok) {
        throw new Error(`Upload gambar gagal (HTTP ${putRes.status}).`);
      }

      updateDraft(localId, (d) => ({
        ...d,
        slides: d.slides.map((s) =>
          s.slideId === slideId
            ? { ...s, uploading: false, r2Key: presign.key, publicUrl: presign.publicUrl }
            : s
        ),
      }));
    } catch (err) {
      updateDraft(localId, (d) => ({
        ...d,
        slides: d.slides.map((s) =>
          s.slideId === slideId
            ? {
                ...s,
                uploading: false,
                error: err instanceof Error ? err.message : "Upload gambar gagal.",
              }
            : s
        ),
      }));
    }
  }

  function handleAddFiles(localId: string, fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    const draft = drafts.find((d) => d.localId === localId);
    const remainingSlots = MAX_SLIDES - (draft?.slides.length ?? 0);
    if (remainingSlots <= 0) {
      setBanner({ type: "error", text: `Maksimal ${MAX_SLIDES} slide per carousel.` });
      return;
    }

    const accepted = files.slice(0, remainingSlots);
    const newSlides: SlideItem[] = [];

    for (const file of accepted) {
      const slideId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = URL.createObjectURL(file);
      if (!file.type.startsWith("image/")) {
        newSlides.push({
          slideId,
          previewUrl,
          fileName: file.name,
          fileSizeBytes: file.size,
          uploading: false,
          error: "Format harus gambar (JPG/PNG/WebP).",
        });
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        newSlides.push({
          slideId,
          previewUrl,
          fileName: file.name,
          fileSizeBytes: file.size,
          uploading: false,
          error: "Ukuran maksimal 10 MB per gambar.",
        });
        continue;
      }
      newSlides.push({
        slideId,
        previewUrl,
        fileName: file.name,
        fileSizeBytes: file.size,
        uploading: true,
      });
      void uploadSingleSlide(localId, slideId, file);
    }

    updateDraft(localId, (d) => ({
      ...d,
      slides: [...d.slides, ...newSlides],
    }));
  }

  function handleTopDropFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBanner(null);

    const files = Array.from(fileList).slice(0, MAX_SLIDES);
    const newDraft = createEmptyDraft(drafts.length);
    const newSlides: SlideItem[] = [];
    const pendingUploads: Array<{ slideId: string; file: File }> = [];

    for (const file of files) {
      const slideId = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const previewUrl = URL.createObjectURL(file);
      if (!file.type.startsWith("image/")) {
        newSlides.push({
          slideId,
          previewUrl,
          fileName: file.name,
          fileSizeBytes: file.size,
          uploading: false,
          error: "Format harus gambar (JPG/PNG/WebP).",
        });
        continue;
      }
      if (file.size > 10 * 1024 * 1024) {
        newSlides.push({
          slideId,
          previewUrl,
          fileName: file.name,
          fileSizeBytes: file.size,
          uploading: false,
          error: "Ukuran maksimal 10 MB per gambar.",
        });
        continue;
      }
      newSlides.push({
        slideId,
        previewUrl,
        fileName: file.name,
        fileSizeBytes: file.size,
        uploading: true,
      });
      pendingUploads.push({ slideId, file });
    }

    if (newSlides.length === 0) return;
    newDraft.slides = newSlides;

    setDrafts((prev) => [...prev, newDraft]);

    pendingUploads.forEach(({ slideId, file }) => {
      void uploadSingleSlide(newDraft.localId, slideId, file);
    });
  }

  function removeSlide(localId: string, slideId: string) {
    updateDraft(localId, (d) => {
      const target = d.slides.find((s) => s.slideId === slideId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return {
        ...d,
        slides: d.slides.filter((s) => s.slideId !== slideId),
      };
    });
  }

  function moveSlide(localId: string, idx: number, direction: -1 | 1) {
    updateDraft(localId, (d) => {
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= d.slides.length) return d;
      const copy = [...d.slides];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return { ...d, slides: copy };
    });
  }

  const readyDrafts = drafts.filter((d) => {
    const validSlides = d.slides.filter((s) => !s.uploading && !s.error && s.r2Key && s.publicUrl);
    const hasPendingUpload = d.slides.some((s) => s.uploading);
    return (
      validSlides.length > 0 &&
      !hasPendingUpload &&
      d.platforms.length > 0 &&
      Boolean(d.scheduledLocal)
    );
  });

  async function handleScheduleAll() {
    if (readyDrafts.length === 0) return;

    const invalidAutoReply = readyDrafts.find(
      (d) =>
        d.platforms.includes("instagram") &&
        d.autoReplyEnabled &&
        !d.autoReplyCommentText.trim() &&
        !d.autoReplyDmText.trim()
    );
    if (invalidAutoReply) {
      setBanner({
        type: "error",
        text: "Auto-Reply Komentar IG aktif: isi minimal Balasan Komentar Publik atau Pesan DM Otomatis.",
      });
      return;
    }

    setSubmitting(true);
    setBanner(null);

    try {
      const payload = {
        items: readyDrafts.map((d) => {
          const validSlides: MediaItem[] = d.slides
            .filter((s) => s.r2Key && s.publicUrl)
            .map((s) => ({
              r2Key: s.r2Key!,
              url: s.publicUrl!,
              fileName: s.fileName,
              fileSizeBytes: s.fileSizeBytes,
            }));

          const firstLine = Array.from(d.caption.trim().split("\n")[0] || "")
            .slice(0, 48)
            .join("");
          const defaultName =
            validSlides.length > 1
              ? `Carousel (${validSlides.length} slide)`
              : validSlides[0]?.fileName || "Image Post";

          const overrides: Record<
            string,
            { customCaption?: string; igCollabUsername?: string }
          > = {};

          if (d.threadsOverride.trim()) {
            overrides.threads = { customCaption: d.threadsOverride.trim() };
          }
          if (d.igCollabUsername.trim()) {
            overrides.instagram = {
              igCollabUsername: d.igCollabUsername.trim().replace(/^@/, ""),
            };
          }

          return {
            postType: "image" as const,
            fileName: firstLine || defaultName,
            r2Key: validSlides[0]?.r2Key ?? "",
            videoUrl: validSlides[0]?.url ?? "",
            mediaItems: validSlides,
            globalCaption: d.caption.trim(),
            scheduledAt: new Date(d.scheduledLocal).toISOString(),
            platforms: d.platforms,
            overrides: Object.keys(overrides).length > 0 ? overrides : undefined,
            autoReply:
              d.platforms.includes("instagram") && d.autoReplyEnabled
                ? {
                    enabled: true,
                    keywords: d.autoReplyKeywords.trim(),
                    replyCommentText: d.autoReplyCommentText.trim(),
                    dmText: d.autoReplyDmText.trim(),
                  }
                : undefined,
          };
        }),
      };

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; count?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menjadwalkan konten gambar.");

      drafts.forEach((d) => d.slides.forEach((s) => URL.revokeObjectURL(s.previewUrl)));
      setDrafts([]);
      setCalendarRefresh((n) => n + 1);
      setBanner({
        type: "success",
        text: `${data.count ?? readyDrafts.length} konten Image/Carousel berhasil dijadwalkan! Geser jadwalnya di Kalender di bawah.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menjadwalkan konten gambar.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Single Image &amp; Carousel Paralel
          </h1>
          <p className="text-sm text-slate-500">
            Upload 1 gambar atau hingga {MAX_SLIDES} slide carousel sekaligus untuk Instagram,
            Facebook, LinkedIn, Threads, dan TikTok Photo Mode.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {drafts.length > 1 && (
            <button
              type="button"
              onClick={autoStaggerDays}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Auto-Stagger +1 Hari
            </button>
          )}

          <button
            type="button"
            disabled={readyDrafts.length === 0 || submitting}
            onClick={handleScheduleAll}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Schedule All Ready ({readyDrafts.length})
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            banner.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Drag & Drop Multi-Image Zone (Otomatis buat Post baru) */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setTopDragging(true);
        }}
        onDragLeave={() => setTopDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setTopDragging(false);
          handleTopDropFiles(e.dataTransfer.files);
        }}
        onClick={() => topFileInputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-7 text-center transition ${
          topDragging
            ? "border-indigo-500 bg-indigo-50/70"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60"
        }`}
      >
        <input
          ref={topFileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          className="hidden"
          onChange={(e) => {
            handleTopDropFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <UploadCloud className="h-5 w-5" />
        </div>
        <p className="text-sm font-semibold text-slate-800">
          Drag &amp; drop gambar ke sini untuk membuat Post baru, atau klik untuk memilih file
        </p>
        <p className="mt-1 text-xs text-slate-500">
          1 gambar = Single Image • 2–{MAX_SLIDES} gambar = Carousel • JPG/PNG/WebP maks 10 MB/gambar
        </p>
      </div>

      {/* Parallel Cards Grid */}
      {drafts.length > 0 && (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {drafts.map((draft, idx) => {
          const threadsSource = draft.threadsOverride.trim() || draft.caption.trim();
          const threadChunks = threadsSource ? splitIntoThreadChunks(threadsSource, 490) : [];
          const hasTikTok = draft.platforms.includes("tiktok");
          const hasInstagram = draft.platforms.includes("instagram");

          return (
            <div
              key={draft.localId}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-4 flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                    Post #{idx + 1}
                  </span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                    {draft.slides.length === 0
                      ? "Belum ada gambar"
                      : draft.slides.length === 1
                      ? "Single Image"
                      : `Carousel (${draft.slides.length} slide)`}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => removeDraft(draft.localId)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  title="Hapus kartu"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Platform Pills */}
              <div className="mb-4 flex flex-wrap gap-1.5">
                {IMAGE_PLATFORMS.map((platform) => {
                  const active = draft.platforms.includes(platform);
                  return (
                    <button
                      key={platform}
                      type="button"
                      onClick={() => togglePlatform(draft.localId, platform)}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                      }`}
                    >
                      {getPlatformLabel(platform, "image")}
                    </button>
                  );
                })}
              </div>

              {hasTikTok && (
                <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  <b>TikTok Photo Mode:</b> Gambar dikirim via proxy domain Vercel (
                  <code>/api/media/...</code>). Pastikan domain ini sudah terverifikasi di TikTok
                  Developer Portal.
                </p>
              )}

              <div className="space-y-4">
                {/* Multi-Slide Uploader (Support Drag & Drop langsung ke kartu) */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (dragOverCardId !== draft.localId) setDragOverCardId(draft.localId);
                  }}
                  onDragLeave={(e) => {
                    e.stopPropagation();
                    if (dragOverCardId === draft.localId) setDragOverCardId(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDragOverCardId(null);
                    handleAddFiles(draft.localId, e.dataTransfer.files);
                  }}
                >
                  <div className="mb-2 flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Slide ({draft.slides.length}/{MAX_SLIDES})
                    </label>
                    {draft.slides.length > 0 && draft.slides.length < MAX_SLIDES && (
                      <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100">
                        <ImagePlus className="h-3.5 w-3.5" />
                        Tambah Slide
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          multiple
                          className="hidden"
                          onChange={(e) => {
                            handleAddFiles(draft.localId, e.target.files);
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>

                  {draft.slides.length === 0 ? (
                    <label
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition ${
                        dragOverCardId === draft.localId
                          ? "border-indigo-500 bg-indigo-50/70"
                          : "border-slate-300 bg-slate-50/70 hover:border-indigo-400 hover:bg-indigo-50/30"
                      }`}
                    >
                      <ImagePlus className="mb-1.5 h-6 w-6 text-slate-400" />
                      <span className="text-xs font-medium text-slate-700">
                        Drag &amp; drop atau klik untuk pilih gambar
                      </span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          handleAddFiles(draft.localId, e.target.files);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  ) : (
                    <div
                      className={`grid grid-cols-3 gap-2.5 rounded-xl p-1 transition sm:grid-cols-4 ${
                        dragOverCardId === draft.localId ? "bg-indigo-50/70 ring-2 ring-indigo-400" : ""
                      }`}
                    >
                      {draft.slides.map((slide, sIdx) => (
                        <div
                          key={slide.slideId}
                          className="group relative overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
                        >
                          <img
                            src={slide.previewUrl}
                            alt={slide.fileName}
                            className="aspect-square w-full object-cover"
                          />
                          <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {sIdx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => removeSlide(draft.localId, slide.slideId)}
                            className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-white hover:bg-red-600"
                            title="Hapus slide"
                          >
                            <X className="h-3 w-3" />
                          </button>

                          {draft.slides.length > 1 && !slide.uploading && (
                            <div className="absolute bottom-1.5 left-1.5 right-1.5 flex justify-between opacity-0 transition group-hover:opacity-100">
                              <button
                                type="button"
                                disabled={sIdx === 0}
                                onClick={() => moveSlide(draft.localId, sIdx, -1)}
                                className="rounded bg-black/70 p-1 text-white disabled:opacity-30"
                                title="Geser kiri"
                              >
                                <ArrowLeft className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={sIdx === draft.slides.length - 1}
                                onClick={() => moveSlide(draft.localId, sIdx, 1)}
                                className="rounded bg-black/70 p-1 text-white disabled:opacity-30"
                                title="Geser kanan"
                              >
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            </div>
                          )}

                          {slide.uploading && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                              <Loader2 className="h-5 w-5 animate-spin" />
                            </div>
                          )}

                          {slide.error && (
                            <div className="absolute inset-x-0 bottom-0 bg-red-600/90 p-1 text-[10px] leading-tight text-white">
                              {slide.error}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Schedule */}
                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Calendar className="h-3.5 w-3.5" />
                    Jadwal Tayang (WIB)
                  </label>
                  <div className="relative">
                    <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="datetime-local"
                      value={draft.scheduledLocal}
                      onChange={(e) =>
                        updateDraft(draft.localId, (d) => ({
                          ...d,
                          scheduledLocal: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-slate-300 py-1.5 pl-9 pr-3 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                </div>

                {/* IG Collab */}
                {hasInstagram && (
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <AtSign className="h-3.5 w-3.5" />
                      Instagram Collaborator (Opsional)
                    </label>
                    <input
                      type="text"
                      value={draft.igCollabUsername}
                      onChange={(e) =>
                        updateDraft(draft.localId, (d) => ({
                          ...d,
                          igCollabUsername: e.target.value,
                        }))
                      }
                      placeholder="Kosongkan untuk pakai default dari Settings (mis. @nugrohoamdal)"
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                    />
                  </div>
                )}

                {/* Auto-Reply Komentar IG Inline (On/Off) */}
                {hasInstagram && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <Bot className="h-4 w-4 text-indigo-600" />
                        <div>
                          <div className="text-xs font-semibold text-slate-800">
                            Auto-Reply Komentar IG
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Balas komentar &amp; kirim DM otomatis khusus postingan ini
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft(draft.localId, (d) => ({
                            ...d,
                            autoReplyEnabled: !d.autoReplyEnabled,
                          }))
                        }
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                          draft.autoReplyEnabled
                            ? "bg-emerald-600 text-white shadow-xs"
                            : "bg-slate-200 text-slate-600 hover:bg-slate-300"
                        }`}
                      >
                        {draft.autoReplyEnabled ? "ON" : "OFF"}
                      </button>
                    </div>

                    {draft.autoReplyEnabled && (
                      <div className="mt-3 space-y-2.5 border-t border-slate-200 pt-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Kata Kunci Komentar (pisahkan koma — kosongkan untuk semua komentar)
                          </label>
                          <input
                            type="text"
                            value={draft.autoReplyKeywords}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                autoReplyKeywords: e.target.value,
                              }))
                            }
                            placeholder="Contoh: mau, info, link, cv"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Balasan Komentar Publik (Opsional)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.autoReplyCommentText}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                autoReplyCommentText: e.target.value,
                              }))
                            }
                            placeholder="Contoh: Cek DM kamu ya kak, linknya sudah meluncur 🙌"
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-600">
                            Kirim DM Otomatis ke Pengomentar (Opsional)
                          </label>
                          <textarea
                            rows={3}
                            value={draft.autoReplyDmText}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                autoReplyDmText: e.target.value,
                              }))
                            }
                            placeholder="Contoh: Halo! Ini link materinya ya: https://..."
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs focus:border-indigo-500 focus:outline-none"
                          />
                        </div>

                        <p className="text-[11px] text-slate-400">
                          Untuk Auto-DM jika ada yang DM langsung (tanpa komentar), tetap diatur di
                          menu <b>Auto-Reply IG</b>.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Caption */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Caption / Copywriting
                    </label>
                    <span className="text-xs text-slate-400">{draft.caption.length} / 2.200</span>
                  </div>
                  <TextFormatToolbar
                    textareaRef={() => textareaRefs.current[draft.localId] ?? null}
                    value={draft.caption}
                    onChange={(nextVal) =>
                      updateDraft(draft.localId, (d) => ({ ...d, caption: nextVal }))
                    }
                  />
                  <textarea
                    ref={(el) => {
                      textareaRefs.current[draft.localId] = el;
                    }}
                    rows={5}
                    maxLength={2200}
                    value={draft.caption}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          textareaRefs.current[draft.localId] ?? null,
                          draft.caption,
                          (nextVal) =>
                            updateDraft(draft.localId, (d) => ({ ...d, caption: nextVal })),
                          "bold"
                        );
                      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          textareaRefs.current[draft.localId] ?? null,
                          draft.caption,
                          (nextVal) =>
                            updateDraft(draft.localId, (d) => ({ ...d, caption: nextVal })),
                          "italic"
                        );
                      }
                    }}
                    onChange={(e) =>
                      updateDraft(draft.localId, (d) => ({ ...d, caption: e.target.value }))
                    }
                    placeholder="Tulis caption untuk Single Image / Carousel di sini..."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-relaxed focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                {/* Auto-Split Threads Preview */}
                {draft.platforms.includes("threads") && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft(draft.localId, (d) => ({
                          ...d,
                          showThreadsPreview: !d.showThreadsPreview,
                        }))
                      }
                      className="flex w-full items-center justify-between text-xs font-semibold text-slate-700"
                    >
                      <span className="flex items-center gap-1.5">
                        <MessageSquareText className="h-4 w-4 text-indigo-600" />
                        {threadChunks.length <= 1
                          ? "Preview Threads (1 post)"
                          : `Auto-Split Threads: otomatis terpecah jadi ${threadChunks.length} utas`}
                      </span>
                      {draft.showThreadsPreview ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>

                    {draft.showThreadsPreview && (
                      <div className="mt-3 space-y-3">
                        <div>
                          <label className="mb-1 block text-[11px] font-medium text-slate-500">
                            Teks Khusus Threads (opsional — kosongkan untuk ikut Caption Utama)
                          </label>
                          <textarea
                            rows={2}
                            value={draft.threadsOverride}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                threadsOverride: e.target.value,
                              }))
                            }
                            placeholder="Kosongkan jika sama dengan Caption Utama di atas..."
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                          />
                        </div>

                        {threadChunks.length > 0 && (
                          <div className="space-y-2">
                            {threadChunks.map((chunk, cIdx) => (
                              <div
                                key={cIdx}
                                className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs text-slate-700"
                              >
                                <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-indigo-600">
                                  <span>
                                    Utas {cIdx + 1}/{threadChunks.length}
                                  </span>
                                  <span className="text-slate-400">{chunk.length}/500</span>
                                </div>
                                <p className="whitespace-pre-wrap">{chunk}</p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
      )}

      {/* Kalender Image & Carousel Inline (Drag & Drop) */}
      <div className="border-t border-slate-200 pt-6">
        <CalendarView mode="image" refreshKey={calendarRefresh} />
      </div>
    </div>
  );
}
