"use client";

import { useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { splitIntoThreadChunks } from "@/lib/threads-utils";
import type { Platform } from "@/lib/types";
import { PLATFORM_LABELS, TEXT_PLATFORMS } from "@/lib/types";
import { CalendarView } from "@/components/CalendarView";
import { applyFormatToTextarea, TextFormatToolbar } from "@/components/TextFormatToolbar";

interface TextDraft {
  localId: string;
  text: string;
  threadsOverride: string;
  showThreadsPreview: boolean;
  scheduledLocal: string;
  platforms: Platform[];
  imagePreview?: string;
  imageName?: string;
  imageUploading?: boolean;
  imageError?: string;
  r2Key?: string;
  imageUrl?: string;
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

function createEmptyDraft(offsetDays = 0): TextDraft {
  return {
    localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: "",
    threadsOverride: "",
    showThreadsPreview: false,
    scheduledLocal: defaultScheduleDate(offsetDays),
    platforms: [...TEXT_PLATFORMS],
  };
}

export function TextPostUploader() {
  const textareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const [drafts, setDrafts] = useState<TextDraft[]>(() => [createEmptyDraft(0)]);
  const [submitting, setSubmitting] = useState(false);
  const [calendarRefresh, setCalendarRefresh] = useState(0);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  function updateDraft(localId: string, updater: (d: TextDraft) => TextDraft) {
    setDrafts((prev) => prev.map((d) => (d.localId === localId ? updater(d) : d)));
  }

  function addDraft() {
    setDrafts((prev) => [...prev, createEmptyDraft(prev.length)]);
  }

  function removeDraft(localId: string) {
    setDrafts((prev) => {
      const target = prev.find((d) => d.localId === localId);
      if (target?.imagePreview) URL.revokeObjectURL(target.imagePreview);
      const next = prev.filter((d) => d.localId !== localId);
      return next.length > 0 ? next : [createEmptyDraft(0)];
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

  async function handleImageUpload(localId: string, file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      updateDraft(localId, (d) => ({ ...d, imageError: "Pilih file gambar (JPG/PNG/WebP)." }));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      updateDraft(localId, (d) => ({ ...d, imageError: "Ukuran gambar maksimal 10 MB." }));
      return;
    }

    const preview = URL.createObjectURL(file);
    updateDraft(localId, (d) => ({
      ...d,
      imagePreview: preview,
      imageName: file.name,
      imageUploading: true,
      imageError: undefined,
    }));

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
        imageUploading: false,
        r2Key: presign.key,
        imageUrl: presign.publicUrl,
      }));
    } catch (err) {
      updateDraft(localId, (d) => ({
        ...d,
        imageUploading: false,
        imageError: err instanceof Error ? err.message : "Upload gambar gagal.",
      }));
    }
  }

  function removeImage(localId: string) {
    updateDraft(localId, (d) => {
      if (d.imagePreview) URL.revokeObjectURL(d.imagePreview);
      return {
        ...d,
        imagePreview: undefined,
        imageName: undefined,
        r2Key: undefined,
        imageUrl: undefined,
        imageError: undefined,
      };
    });
  }

  const readyDrafts = drafts.filter(
    (d) =>
      d.text.trim().length > 0 &&
      d.platforms.length > 0 &&
      d.scheduledLocal &&
      !d.imageUploading
  );

  async function handleScheduleAll() {
    if (readyDrafts.length === 0) return;
    setSubmitting(true);
    setBanner(null);

    try {
      const payload = {
        items: readyDrafts.map((d) => ({
          postType: "text" as const,
          fileName:
            Array.from(d.text.trim().split("\n")[0] || "")
              .slice(0, 48)
              .join("") || "Text Post",
          r2Key: d.r2Key ?? "",
          videoUrl: d.imageUrl ?? "",
          globalCaption: d.text.trim(),
          scheduledAt: new Date(d.scheduledLocal).toISOString(),
          platforms: d.platforms,
          overrides: d.threadsOverride.trim()
            ? {
                threads: {
                  customCaption: d.threadsOverride.trim(),
                },
              }
            : undefined,
        })),
      };

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; count?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menjadwalkan tulisan.");

      setDrafts([createEmptyDraft(0)]);
      setCalendarRefresh((n) => n + 1);
      setBanner({
        type: "success",
        text: `${data.count ?? readyDrafts.length} tulisan berhasil dijadwalkan! Lihat & geser jadwalnya di Kalender Text di bawah.`,
      });
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menjadwalkan tulisan.",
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
            Text Post Paralel (LinkedIn + Threads)
          </h1>
          <p className="text-sm text-slate-500">
            Tulis beberapa konten sekaligus. Untuk Threads, tulisan &gt;500 karakter otomatis
            dipecah rapi menjadi beberapa utas bersambung di bawahnya!
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={addDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-4 w-4" />
            Tambah Post
          </button>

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

      {/* Parallel Text Cards Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {drafts.map((draft, idx) => {
          const threadsSource = draft.threadsOverride.trim() || draft.text.trim();
          const threadChunks = threadsSource ? splitIntoThreadChunks(threadsSource, 490) : [];

          return (
            <div
              key={draft.localId}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700">
                    Post #{idx + 1}
                  </span>
                  <div className="flex gap-1.5">
                    {TEXT_PLATFORMS.map((platform) => {
                      const active = draft.platforms.includes(platform);
                      return (
                        <button
                          key={platform}
                          type="button"
                          onClick={() => togglePlatform(draft.localId, platform)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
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

                <button
                  type="button"
                  onClick={() => removeDraft(draft.localId)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  title="Hapus kartu"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-4">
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

                {/* Main Text */}
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Tulisan Utama (LinkedIn &amp; Threads)
                    </label>
                    <span className="text-xs text-slate-400">{draft.text.length} / 3.000</span>
                  </div>
                  <TextFormatToolbar
                    textareaRef={() => textareaRefs.current[draft.localId] ?? null}
                    value={draft.text}
                    onChange={(nextVal) =>
                      updateDraft(draft.localId, (d) => ({ ...d, text: nextVal }))
                    }
                  />
                  <textarea
                    ref={(el) => {
                      textareaRefs.current[draft.localId] = el;
                    }}
                    rows={7}
                    maxLength={3000}
                    value={draft.text}
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          textareaRefs.current[draft.localId] ?? null,
                          draft.text,
                          (nextVal) => updateDraft(draft.localId, (d) => ({ ...d, text: nextVal })),
                          "bold"
                        );
                      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                        e.preventDefault();
                        applyFormatToTextarea(
                          textareaRefs.current[draft.localId] ?? null,
                          draft.text,
                          (nextVal) => updateDraft(draft.localId, (d) => ({ ...d, text: nextVal })),
                          "italic"
                        );
                      }
                    }}
                    onChange={(e) =>
                      updateDraft(draft.localId, (d) => ({ ...d, text: e.target.value }))
                    }
                    placeholder="Tulis insight, cerita, atau tips karier di sini...&#10;&#10;Kalau panjang (>500 karakter), Threads otomatis memecahnya jadi beberapa utas rapi di bawahnya."
                    className="w-full rounded-xl border border-slate-300 p-3 text-sm leading-relaxed focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-100"
                  />
                </div>

                {/* Optional Image Attachment */}
                <div>
                  {draft.imagePreview ? (
                    <div className="relative inline-block overflow-hidden rounded-xl border border-slate-200">
                      <img
                        src={draft.imagePreview}
                        alt={draft.imageName || "Attachment"}
                        className="max-h-40 object-contain"
                      />
                      <button
                        type="button"
                        onClick={() => removeImage(draft.localId)}
                        className="absolute right-2 top-2 rounded-full bg-black/70 p-1 text-white hover:bg-red-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                      {draft.imageUploading && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/40 text-xs font-semibold text-white">
                          <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                          Mengupload...
                        </div>
                      )}
                    </div>
                  ) : (
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-indigo-400 hover:text-indigo-700">
                      <ImagePlus className="h-4 w-4" />
                      Lampirkan 1 Gambar (Opsional)
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleImageUpload(draft.localId, e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                    </label>
                  )}
                  {draft.imageError && (
                    <p className="mt-1 text-xs text-red-600">{draft.imageError}</p>
                  )}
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
                            Teks Khusus Threads (opsional — kosongkan untuk ikut Tulisan Utama)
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
                            placeholder="Kosongkan jika sama dengan Tulisan Utama di atas..."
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

      {/* Kalender Text & Threads Inline (Drag & Drop) */}
      <div className="border-t border-slate-200 pt-6">
        <CalendarView mode="text" refreshKey={calendarRefresh} />
      </div>
    </div>
  );
}
