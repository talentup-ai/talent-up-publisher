"use client";

import { useEffect, useRef, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  FlaskConical,
  Loader2,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
  AlertCircle,
} from "lucide-react";
import type { ArticleDraft, IgTrialStrategy, Platform } from "@/lib/types";
import { ALL_PLATFORMS, PLATFORM_LABELS } from "@/lib/types";
import { CalendarView } from "@/components/CalendarView";
import { applyFormatToTextarea, TextFormatToolbar } from "@/components/TextFormatToolbar";

interface VideoDraft {
  localId: string;
  file: File;
  previewUrl: string;
  fileName: string;
  fileSizeBytes: number;
  durationSeconds?: number;
  uploadState: "uploading" | "uploaded" | "error";
  uploadProgress: number;
  uploadError?: string;
  r2Key?: string;
  videoUrl?: string;
  globalCaption: string;
  scheduledLocal: string; // YYYY-MM-DDTHH:mm (local browser time / WIB)
  platforms: Platform[];
  igCollabUsername: string;
  igTrialStrategy: IgTrialStrategy | null;
  showOverrides: boolean;
  articleDraft?: ArticleDraft | null;
  generatingArticle?: boolean;
  articleError?: string;
  overrides: Partial<
    Record<
      Platform,
      {
        customTitle?: string;
        customCaption?: string;
      }
    >
  >;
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

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BatchUploader() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const captionRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [drafts, setDrafts] = useState<VideoDraft[]>([]);
  const [defaultIgCollab, setDefaultIgCollab] = useState("");
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.settings?.default_ig_collab) {
          setDefaultIgCollab(data.settings.default_ig_collab);
        }
      })
      .catch(() => {});
  }, []);

  function updateDraft(localId: string, updater: (d: VideoDraft) => VideoDraft) {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? updater(d) : d)));
  }

  async function uploadSingleFileToR2(localId: string, file: File) {
    try {
      const presignRes = await fetch("/api/upload/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || "video/mp4",
        }),
      });
      const presignData = (await presignRes.json()) as {
        uploadUrl?: string;
        key?: string;
        publicUrl?: string;
        error?: string;
      };
      if (!presignRes.ok || !presignData.uploadUrl || !presignData.key || !presignData.publicUrl) {
        throw new Error(presignData.error || "Gagal mendapatkan URL upload Supabase Storage.");
      }

      // Gunakan XMLHttpRequest agar dapat progress upload real-time
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", presignData.uploadUrl!);
        xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            const pct = Math.round((ev.loaded / ev.total) * 100);
            updateDraft(localId, (d) => ({ ...d, uploadProgress: pct }));
          }
        };
        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else reject(new Error(`Upload gagal (HTTP ${xhr.status}). Pastikan ukuran video <= 50 MB.`));
        };
        xhr.onerror = () => reject(new Error("Koneksi upload ke Supabase Storage terputus."));
        xhr.send(file);
      });

      updateDraft(localId, (d) => ({
        ...d,
        uploadState: "uploaded",
        uploadProgress: 100,
        r2Key: presignData.key,
        videoUrl: presignData.publicUrl,
      }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload gagal.";
      updateDraft(localId, (d) => ({
        ...d,
        uploadState: "error",
        uploadError: msg,
      }));
    }
  }

  function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBanner(null);

    const videoFiles = Array.from(fileList).filter((f) => f.type.startsWith("video/"));
    if (videoFiles.length === 0) {
      setBanner({ type: "error", text: "Pilih file video (.mp4, .mov, dll)." });
      return;
    }

    const oversized = videoFiles.find((f) => f.size > 50 * 1024 * 1024);
    if (oversized) {
      setBanner({
        type: "error",
        text: `File "${oversized.name}" melebihi 50 MB (batas Supabase Free Tier). Kompres dulu videonya di bawah 50 MB ya.`,
      });
      return;
    }

    const startIndex = drafts.length;
    const newDrafts: VideoDraft[] = videoFiles.map((file, idx) => ({
      localId: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      fileName: file.name,
      fileSizeBytes: file.size,
      uploadState: "uploading",
      uploadProgress: 0,
      globalCaption: "",
      scheduledLocal: defaultScheduleDate(startIndex + idx),
      platforms: [...ALL_PLATFORMS],
      igCollabUsername: defaultIgCollab,
      igTrialStrategy: null,
      showOverrides: false,
      overrides: {},
    }));

    setDrafts((prev) => [...prev, ...newDrafts]);

    // Upload semua video secara paralel ke Cloudflare R2
    newDrafts.forEach((d) => {
      void uploadSingleFileToR2(d.localId, d.file);
    });
  }

  function removeDraft(localId: string) {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localId);
      if (target) URL.revokeObjectURL(target.previewUrl);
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
      prev.map((d, idx) => {
        const next = new Date(baseDate.getTime() + idx * 24 * 60 * 60 * 1000);
        return { ...d, scheduledLocal: toLocalDateTimeInput(next) };
      })
    );
  }

  const readyDrafts = drafts.filter(
    (d) => d.uploadState === "uploaded" && d.platforms.length > 0 && d.scheduledLocal
  );

  async function handleGenerateArticle(localId: string) {
    const draft = drafts.find((d) => d.localId === localId);
    if (!draft || !draft.videoUrl) return;

    updateDraft(localId, (d) => ({
      ...d,
      generatingArticle: true,
      articleError: undefined,
    }));

    try {
      const res = await fetch("/api/articles/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          videoUrl: draft.videoUrl,
          caption: draft.globalCaption,
          fileName: draft.fileName,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; article?: ArticleDraft; error?: string };
      if (!res.ok || !data.article) {
        throw new Error(data.error || "Gagal generate artikel SEO.");
      }
      updateDraft(localId, (d) => ({
        ...d,
        articleDraft: data.article,
        generatingArticle: false,
      }));
    } catch (err) {
      updateDraft(localId, (d) => ({
        ...d,
        generatingArticle: false,
        articleError: err instanceof Error ? err.message : "Gagal generate artikel.",
      }));
    }
  }

  async function handleScheduleAll() {
    if (readyDrafts.length === 0) return;
    setSubmitting(true);
    setBanner(null);

    try {
      const payload = {
        items: readyDrafts.map((d) => ({
          fileName: d.fileName,
          r2Key: d.r2Key!,
          videoUrl: d.videoUrl!,
          fileSizeBytes: d.fileSizeBytes,
          durationSeconds: d.durationSeconds,
          globalCaption: d.globalCaption,
          scheduledAt: new Date(d.scheduledLocal).toISOString(),
          platforms: d.platforms,
          articleDraft: d.platforms.includes("portfolio_article") ? d.articleDraft ?? null : null,
          overrides: {
            ...d.overrides,
            instagram: {
              ...d.overrides.instagram,
              igCollabUsername: d.igTrialStrategy ? "" : d.igCollabUsername,
              igTrialStrategy: d.igTrialStrategy,
            },
          },
        })),
      };

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; count?: number; error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan jadwal.");
      }

      // Bersihkan draft yang sudah berhasil masuk antrean & refresh kalender di bawah
      const readyIds = new Set(readyDrafts.map((r) => r.localId));
      setDrafts((prev) => prev.filter((d) => !readyIds.has(d.localId)));
      setCalendarRefresh((n) => n + 1);
      setBanner({
        type: "success",
        text: `${data.count ?? readyDrafts.length} video berhasil dijadwalkan! Lihat & geser jadwalnya di Kalender Video di bawah.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menjadwalkan batch video.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header & Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Batch Upload Paralel
          </h1>
          <p className="text-sm text-slate-500">
            Drop beberapa video sekaligus, isi 1 copywriting utama (bisa di-edit per platform), atur
            jadwal masing-masing, lalu klik Schedule All.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {drafts.length > 1 && (
            <button
              type="button"
              onClick={autoStaggerDays}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              title="Set jadwal berurutan +1 hari dari video pertama"
            >
              <Sparkles className="h-4 w-4 text-indigo-600" />
              Auto-Stagger +1 Hari
            </button>
          )}
          <button
            type="button"
            disabled={readyDrafts.length === 0 || submitting}
            onClick={handleScheduleAll}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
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

      {/* Drag & Drop Multi-Video Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
          dragging
            ? "border-indigo-500 bg-indigo-50/70"
            : "border-slate-300 bg-white hover:border-indigo-400 hover:bg-slate-50/60"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          multiple
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
          <UploadCloud className="h-6 w-6" />
        </div>
        <p className="text-sm font-semibold text-slate-800">
          Drag & drop beberapa video sekaligus ke sini, atau klik untuk memilih file
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Format MP4/MOV vertikal (9:16), maks 50 MB per video (Supabase Free Tier). Otomatis
          terhapus setelah ter-posting.
        </p>
      </div>

      {/* Parallel Video Cards Grid */}
      {drafts.length > 0 && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 xl:grid-cols-3">
          {drafts.map((draft, idx) => (
            <div
              key={draft.localId}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
            >
              {/* Video Preview Header */}
              <div className="relative bg-slate-950">
                <video
                  src={draft.previewUrl}
                  controls
                  muted
                  playsInline
                  onLoadedMetadata={(e) => {
                    const dur = Math.round(e.currentTarget.duration);
                    if (Number.isFinite(dur)) {
                      updateDraft(draft.localId, (d) => ({ ...d, durationSeconds: dur }));
                    }
                  }}
                  className="h-52 w-full object-contain"
                />
                <span className="absolute left-3 top-3 rounded-md bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
                  #{idx + 1}
                </span>
                <button
                  type="button"
                  onClick={() => removeDraft(draft.localId)}
                  className="absolute right-3 top-3 rounded-lg bg-black/70 p-1.5 text-white/90 transition hover:bg-red-600"
                  title="Hapus video dari batch"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              {/* Upload Progress Status */}
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-slate-700" title={draft.fileName}>
                    {draft.fileName}
                  </span>
                  <span className="shrink-0 text-slate-500">
                    {formatSize(draft.fileSizeBytes)}
                    {draft.durationSeconds ? ` • ${draft.durationSeconds}s` : ""}
                  </span>
                </div>

                {draft.uploadState === "uploading" && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200">
                      <div
                        className="h-full bg-indigo-600 transition-all"
                        style={{ width: `${draft.uploadProgress}%` }}
                      />
                    </div>
                    <span className="font-medium text-indigo-600">{draft.uploadProgress}%</span>
                  </div>
                )}

                {draft.uploadState === "uploaded" && (
                  <div className="mt-1 flex items-center gap-1 font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Siap dijadwalkan (tersimpan sementara di Supabase)
                  </div>
                )}

                {draft.uploadState === "error" && (
                  <div className="mt-1 flex items-center justify-between gap-2 text-red-600">
                    <span className="truncate">{draft.uploadError}</span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(draft.localId, (d) => ({
                          ...d,
                          uploadState: "uploading",
                          uploadProgress: 0,
                          uploadError: undefined,
                        }));
                        void uploadSingleFileToR2(draft.localId, draft.file);
                      }}
                      className="shrink-0 font-semibold underline"
                    >
                      Coba lagi
                    </button>
                  </div>
                )}
              </div>

              {/* Card Body */}
              <div className="flex flex-1 flex-col gap-4 p-4">
                {/* Schedule */}
                <div>
                  <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <Calendar className="h-3.5 w-3.5" />
                    Jadwal Tayang (Waktu Lokal)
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

                {/* Target Platforms */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Platform Target
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_PLATFORMS.map((platform) => {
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
                          {PLATFORM_LABELS[platform]}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* IG Trial Reel & Collab */}
                {draft.platforms.includes("instagram") && (
                  <div className="space-y-3">
                    <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3">
                      <label className="flex cursor-pointer items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <FlaskConical className="h-3.5 w-3.5 text-indigo-600" />
                          Trial Reel (tayang ke non-follower dulu)
                        </span>
                        <input
                          type="checkbox"
                          checked={draft.igTrialStrategy !== null}
                          onChange={(e) =>
                            updateDraft(draft.localId, (d) => ({
                              ...d,
                              igTrialStrategy: e.target.checked ? "SS_PERFORMANCE" : null,
                            }))
                          }
                          className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </label>

                      {draft.igTrialStrategy !== null && (
                        <div className="mt-2.5 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                igTrialStrategy: "SS_PERFORMANCE",
                              }))
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                              draft.igTrialStrategy === "SS_PERFORMANCE"
                                ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            Auto Graduate (jika performa bagus)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                igTrialStrategy: "MANUAL",
                              }))
                            }
                            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition ${
                              draft.igTrialStrategy === "MANUAL"
                                ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                            }`}
                          >
                            Manual (bagikan sendiri di IG)
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        <Users className="h-3.5 w-3.5" />
                        IG Collab (opsional)
                      </label>
                      <input
                        type="text"
                        disabled={draft.igTrialStrategy !== null}
                        value={draft.igCollabUsername}
                        onChange={(e) =>
                          updateDraft(draft.localId, (d) => ({
                            ...d,
                            igCollabUsername: e.target.value,
                          }))
                        }
                        placeholder={
                          draft.igTrialStrategy !== null
                            ? "Dinonaktifkan saat mode Trial Reel aktif"
                            : "username_ig_pribadi (tanpa @)"
                        }
                        className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>
                )}

                {/* Global Caption */}
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Copywriting / Caption Utama
                  </label>
                  <TextFormatToolbar
                    textareaRef={() => captionRefs.current[draft.localId] ?? null}
                    value={draft.globalCaption}
                    onChange={(nextVal) =>
                      updateDraft(draft.localId, (d) => ({ ...d, globalCaption: nextVal }))
                    }
                  />
                  <textarea
                    ref={(el) => {
                      captionRefs.current[draft.localId] = el;
                    }}
                    rows={4}
                    value={draft.globalCaption}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          captionRefs.current[draft.localId] ?? null,
                          draft.globalCaption,
                          (nextVal) =>
                            updateDraft(draft.localId, (d) => ({ ...d, globalCaption: nextVal })),
                          "bold"
                        );
                      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          captionRefs.current[draft.localId] ?? null,
                          draft.globalCaption,
                          (nextVal) =>
                            updateDraft(draft.localId, (d) => ({ ...d, globalCaption: nextVal })),
                          "italic"
                        );
                      }
                    }}
                    onChange={(e) =>
                      updateDraft(draft.localId, (d) => ({
                        ...d,
                        globalCaption: e.target.value,
                      }))
                    }
                    placeholder="Tulis caption & hashtag utama di sini. Otomatis dipakai ke semua platform..."
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                {/* Artikel Portfolio SEO & GEO Generator */}
                {draft.platforms.includes("portfolio_article") && (
                  <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                        <FileText className="h-3.5 w-3.5 text-indigo-600" />
                        Artikel Portfolio SEO & GEO
                      </span>
                      <button
                        type="button"
                        disabled={draft.uploadState !== "uploaded" || draft.generatingArticle}
                        onClick={() => void handleGenerateArticle(draft.localId)}
                        className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {draft.generatingArticle ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Sparkles className="h-3 w-3" />
                        )}
                        {draft.articleDraft ? "Regenerate AI" : "Generate dari Video"}
                      </button>
                    </div>

                    {draft.articleError && (
                      <p className="text-[11px] font-medium text-red-600">{draft.articleError}</p>
                    )}

                    {draft.articleDraft ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={draft.articleDraft.title}
                          onChange={(e) =>
                            updateDraft(draft.localId, (d) =>
                              d.articleDraft
                                ? { ...d, articleDraft: { ...d.articleDraft, title: e.target.value } }
                                : d
                            )
                          }
                          placeholder="Judul Artikel SEO"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
                        />
                        <input
                          type="text"
                          value={draft.articleDraft.slug}
                          onChange={(e) =>
                            updateDraft(draft.localId, (d) =>
                              d.articleDraft
                                ? { ...d, articleDraft: { ...d.articleDraft, slug: e.target.value } }
                                : d
                            )
                          }
                          placeholder="slug-artikel"
                          className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-mono text-slate-600"
                        />
                        <textarea
                          rows={2}
                          value={draft.articleDraft.summary}
                          onChange={(e) =>
                            updateDraft(draft.localId, (d) =>
                              d.articleDraft
                                ? {
                                    ...d,
                                    articleDraft: { ...d.articleDraft, summary: e.target.value },
                                  }
                                : d
                            )
                          }
                          placeholder="Ringkasan TL;DR (answer-first)"
                          className="w-full rounded-lg border border-indigo-200 bg-white p-2 text-xs text-slate-700"
                        />
                        <p className="text-[11px] text-indigo-700">
                          Tags: {draft.articleDraft.tags.join(", ")} • {draft.articleDraft.faqs.length}{" "}
                          FAQ siap diterbitkan ke nugrohoamdalportfolio.dpdns.org
                        </p>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-600">
                        Klik <b>Generate dari Video</b> untuk preview & edit sekarang, atau biarkan
                        kosong agar otomatis di-generate AI saat jam tayang tiba.
                      </p>
                    )}
                  </div>
                )}

                {/* Per-Platform Override Accordion */}
                <div className="border-t border-slate-100 pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(draft.localId, (d) => ({
                        ...d,
                        showOverrides: !d.showOverrides,
                      }))
                    }
                    className="flex w-full items-center justify-between text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                  >
                    <span className="flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      Customize per Platform (Opsional)
                    </span>
                    {draft.showOverrides ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {draft.showOverrides && (
                    <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3">
                      {draft.platforms.includes("youtube") && (
                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-700">
                            Judul Khusus YouTube Shorts (maks 100 karakter)
                          </label>
                          <input
                            type="text"
                            maxLength={100}
                            value={draft.overrides.youtube?.customTitle ?? ""}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                overrides: {
                                  ...d.overrides,
                                  youtube: {
                                    ...d.overrides.youtube,
                                    customTitle: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder="Kosongkan untuk pakai baris pertama caption"
                            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                      )}

                      {draft.platforms
                        .filter((p) => p !== "portfolio_article")
                        .map((platform) => (
                        <div key={platform}>
                          <label className="mb-1 block text-xs font-medium text-slate-700">
                            Caption Khusus {PLATFORM_LABELS[platform]}
                          </label>
                          <textarea
                            rows={2}
                            value={draft.overrides[platform]?.customCaption ?? ""}
                            onChange={(e) =>
                              updateDraft(draft.localId, (d) => ({
                                ...d,
                                overrides: {
                                  ...d.overrides,
                                  [platform]: {
                                    ...d.overrides[platform],
                                    customCaption: e.target.value,
                                  },
                                },
                              }))
                            }
                            placeholder="Kosongkan jika sama dengan Caption Utama"
                            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Kalender Video Inline (Drag & Drop) */}
      <div className="border-t border-slate-200 pt-6">
        <CalendarView mode="video" refreshKey={calendarRefresh} />
      </div>
    </div>
  );
}
