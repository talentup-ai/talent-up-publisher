"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  GripVertical,
  Image as ImageIcon,
  Loader2,
  PenSquare,
  RefreshCw,
  Video,
  X,
} from "lucide-react";
import type { PostWithJobs } from "@/lib/types";
import { getPlatformLabel } from "@/lib/types";

interface ExternalCalendarItem {
  id: string;
  source: "facebook_scheduled" | "instagram_published" | "threads_published";
  title: string;
  scheduledAt: string;
  url?: string;
}

const DAY_HEADERS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

function toDateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toLocalDateTimeInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

function isPostDraggable(post: PostWithJobs): boolean {
  return post.platform_jobs.some((j) => j.status === "queued" || j.status === "failed");
}

function buildMonthGrid(year: number, monthIndex: number): Date[] {
  const firstOfMonth = new Date(year, monthIndex, 1);
  // Senin = 0, Minggu = 6
  const startDayOfWeek = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, monthIndex, 1 - startDayOfWeek);
  const cells: Date[] = [];
  for (let i = 0; i < 42; i++) {
    cells.push(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  }
  return cells;
}

interface CalendarViewProps {
  mode?: "all" | "video" | "text" | "image";
  refreshKey?: number;
}

export function CalendarView({ mode = "all", refreshKey = 0 }: CalendarViewProps) {
  const today = useMemo(() => new Date(), []);
  const [viewYear, setViewYear] = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth());
  const [posts, setPosts] = useState<PostWithJobs[]>([]);
  const [externalItems, setExternalItems] = useState<ExternalCalendarItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [draggingPostId, setDraggingPostId] = useState<string | null>(null);
  const [dragOverDateKey, setDragOverDateKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Modal state untuk ubah jam/menit & lihat detail
  const [selectedPost, setSelectedPost] = useState<PostWithJobs | null>(null);
  const [modalDateTime, setModalDateTime] = useState("");
  const [savingModal, setSavingModal] = useState(false);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/calendar?sync=1");
      const data = (await res.json()) as {
        posts?: PostWithJobs[];
        externalItems?: ExternalCalendarItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat kalender.");
      setPosts(data.posts ?? []);
      setExternalItems(data.externalItems ?? []);
    } catch (err) {
      setToast({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memuat kalender.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar, refreshKey]);

  const showToast = (type: "success" | "error", text: string) => {
    setToast({ type, text });
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 3500);
  };

  async function reschedulePost(post: PostWithJobs, newDate: Date) {
    const newIso = newDate.toISOString();
    const oldPosts = posts;

    // Optimistic UI update — langsung pindah di kalender!
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              scheduled_at: newIso,
              platform_jobs: p.platform_jobs.map((j) =>
                j.status === "queued" || j.status === "failed"
                  ? { ...j, scheduled_at: newIso }
                  : j
              ),
            }
          : p
      )
    );

    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scheduledAt: newIso }),
      });
      const data = (await res.json()) as { ok?: boolean; rescheduledCount?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal memindahkan jadwal.");

      const pretty = new Intl.DateTimeFormat("id-ID", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(newDate);
      showToast(
        "success",
        `Jadwal dipindahkan ke ${pretty} (${data.rescheduledCount ?? 0} platform diperbarui).`
      );
    } catch (err) {
      setPosts(oldPosts);
      showToast("error", err instanceof Error ? err.message : "Gagal memindahkan jadwal.");
    }
  }

  function handleDropOnDate(targetDate: Date) {
    setDragOverDateKey(null);
    if (!draggingPostId) return;
    const post = posts.find((p) => p.id === draggingPostId);
    setDraggingPostId(null);
    if (!post || !isPostDraggable(post)) return;

    const oldDate = new Date(post.scheduled_at);
    // Pertahankan jam & menit aslinya, hanya ganti tanggal/bulan/tahun
    const moved = new Date(
      targetDate.getFullYear(),
      targetDate.getMonth(),
      targetDate.getDate(),
      oldDate.getHours(),
      oldDate.getMinutes(),
      0,
      0
    );

    if (toDateKey(oldDate) === toDateKey(moved)) return;
    void reschedulePost(post, moved);
  }

  function openPostModal(post: PostWithJobs) {
    setSelectedPost(post);
    setModalDateTime(toLocalDateTimeInput(new Date(post.scheduled_at)));
  }

  async function handleSaveModalTime(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPost || !modalDateTime) return;
    const parsed = new Date(modalDateTime);
    if (Number.isNaN(parsed.getTime())) return;
    setSavingModal(true);
    await reschedulePost(selectedPost, parsed);
    setSavingModal(false);
    setSelectedPost(null);
  }

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const todayKey = toDateKey(today);
  const monthLabel = new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(new Date(viewYear, viewMonth, 1));

  // Filter post & external items sesuai mode halaman (video vs text vs image)
  const filteredPosts = useMemo(() => {
    if (mode === "video") return posts.filter((p) => (p.post_type ?? "video") === "video");
    if (mode === "text") return posts.filter((p) => p.post_type === "text");
    if (mode === "image") return posts.filter((p) => p.post_type === "image");
    return posts;
  }, [posts, mode]);

  const filteredExternal = useMemo(() => {
    if (mode === "video") {
      return externalItems.filter(
        (e) => e.source === "facebook_scheduled" || e.source === "instagram_published"
      );
    }
    if (mode === "text") {
      return externalItems.filter((e) => e.source === "threads_published");
    }
    return externalItems;
  }, [externalItems, mode]);

  // Kelompokkan post & external items berdasarkan YYYY-MM-DD lokal
  const postsByDay = useMemo(() => {
    const map = new Map<string, PostWithJobs[]>();
    for (const p of filteredPosts) {
      const k = toDateKey(new Date(p.scheduled_at));
      const arr = map.get(k) ?? [];
      arr.push(p);
      map.set(k, arr);
    }
    return map;
  }, [filteredPosts]);

  const externalByDay = useMemo(() => {
    const map = new Map<string, ExternalCalendarItem[]>();
    for (const item of filteredExternal) {
      const k = toDateKey(new Date(item.scheduledAt));
      const arr = map.get(k) ?? [];
      arr.push(item);
      map.set(k, arr);
    }
    return map;
  }, [filteredExternal]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900">
            <CalendarDays className="h-5 w-5 text-indigo-600" />
            {mode === "video"
              ? "Kalender Jadwal Video"
              : mode === "text"
              ? "Kalender Jadwal Text (LinkedIn & Threads)"
              : mode === "image"
              ? "Kalender Jadwal Image & Carousel"
              : "Kalender Jadwal Konten"}
          </h2>
          <p className="text-xs text-slate-500">
            Tahan klik &amp; geser kartu ungu ke tanggal lain untuk pindah hari, atau klik kartu
            untuk ubah jam tayangnya.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white">
            <button
              type="button"
              onClick={prevMonth}
              className="p-2 text-slate-600 hover:bg-slate-50"
              title="Bulan sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-36 px-3 text-center text-sm font-semibold capitalize text-slate-800">
              {monthLabel}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              className="p-2 text-slate-600 hover:bg-slate-50"
              title="Bulan berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setViewYear(today.getFullYear());
              setViewMonth(today.getMonth());
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Hari Ini
          </button>

          <button
            type="button"
            onClick={() => void loadCalendar()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Sync Sosmed
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
          Terjadwal di Hub (Bisa Drag &amp; Drop)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Sudah Tayang / Selesai
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-sky-500" />
          FB Scheduled (Meta Business Suite)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-400" />
          Riwayat IG / Threads
        </span>
      </div>

      {toast && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium ${
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{toast.text}</span>
        </div>
      )}

      {/* Calendar Grid */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="min-w-[820px]">
          {/* Weekday Headers */}
          <div className="grid grid-cols-7 border-b border-slate-200 bg-slate-50">
            {DAY_HEADERS.map((day) => (
              <div
                key={day}
                className="px-3 py-2.5 text-center text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                {day}
              </div>
            ))}
          </div>

          {/* 42 Day Cells */}
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-200">
            {cells.map((cellDate) => {
              const key = toDateKey(cellDate);
              const isCurrentMonth = cellDate.getMonth() === viewMonth;
              const isToday = key === todayKey;
              const isDragOver = dragOverDateKey === key;
              const dayPosts = postsByDay.get(key) ?? [];
              const dayExternal = externalByDay.get(key) ?? [];

              return (
                <div
                  key={key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverDateKey !== key) setDragOverDateKey(key);
                  }}
                  onDragLeave={() => {
                    if (dragOverDateKey === key) setDragOverDateKey(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleDropOnDate(cellDate);
                  }}
                  className={`min-h-32 p-2 transition ${
                    isDragOver
                      ? "bg-indigo-50 ring-2 ring-inset ring-indigo-400"
                      : isCurrentMonth
                      ? "bg-white"
                      : "bg-slate-50/70"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday
                          ? "bg-indigo-600 text-white"
                          : isCurrentMonth
                          ? "text-slate-700"
                          : "text-slate-400"
                      }`}
                    >
                      {cellDate.getDate()}
                    </span>
                    {dayPosts.length + dayExternal.length > 0 && (
                      <span className="text-[10px] font-medium text-slate-400">
                        {dayPosts.length + dayExternal.length} item
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {/* Talent Up Hub Posts */}
                    {dayPosts.map((post) => {
                      const canDrag = isPostDraggable(post);
                      const isText = post.post_type === "text";
                      const isImage = post.post_type === "image";
                      const slideCount = post.media_items?.length ?? 0;
                      const title =
                        post.global_caption?.trim().split("\n")[0] || post.file_name || "Konten";

                      return (
                        <div
                          key={post.id}
                          draggable={canDrag}
                          onDragStart={(e) => {
                            if (!canDrag) return;
                            setDraggingPostId(post.id);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", post.id);
                          }}
                          onDragEnd={() => {
                            setDraggingPostId(null);
                            setDragOverDateKey(null);
                          }}
                          onClick={() => openPostModal(post)}
                          className={`group rounded-lg border p-1.5 text-[11px] transition ${
                            canDrag
                              ? "cursor-grab border-indigo-200 bg-indigo-50/90 text-indigo-950 hover:border-indigo-400 active:cursor-grabbing"
                              : "cursor-pointer border-emerald-200 bg-emerald-50/80 text-emerald-950 hover:border-emerald-400"
                          } ${draggingPostId === post.id ? "opacity-40" : ""}`}
                          title={
                            canDrag
                              ? "Tahan & geser ke tanggal lain untuk pindah jadwal, atau klik untuk ubah jam"
                              : "Klik untuk lihat detail"
                          }
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold">
                            <span className="flex items-center gap-1 truncate">
                              {canDrag && (
                                <GripVertical className="h-3 w-3 shrink-0 text-indigo-400" />
                              )}
                              {isText ? (
                                <PenSquare className="h-3 w-3 shrink-0" />
                              ) : isImage ? (
                                <ImageIcon className="h-3 w-3 shrink-0" />
                              ) : (
                                <Video className="h-3 w-3 shrink-0" />
                              )}
                              <span>{formatTime(post.scheduled_at)}</span>
                              {isImage && slideCount > 1 && (
                                <span className="rounded bg-indigo-100 px-1 text-[9px] text-indigo-700">
                                  {slideCount}x
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-[10px] opacity-75">
                              {post.platform_jobs.length}ch
                            </span>
                          </div>
                          <p className="mt-0.5 line-clamp-2 leading-tight">{title}</p>
                        </div>
                      );
                    })}

                    {/* External Synced Social Posts (FB MBS Scheduled, IG/Threads Published) */}
                    {dayExternal.map((ext) => {
                      const isFbSched = ext.source === "facebook_scheduled";
                      const badge =
                        ext.source === "facebook_scheduled"
                          ? "FB MBS"
                          : ext.source === "instagram_published"
                          ? "IG"
                          : "Threads";

                      return (
                        <a
                          key={ext.id}
                          href={ext.url || "#"}
                          target={ext.url ? "_blank" : undefined}
                          rel="noreferrer"
                          onClick={(e) => {
                            if (!ext.url) e.preventDefault();
                          }}
                          className={`block rounded-lg border px-1.5 py-1 text-[10px] transition ${
                            isFbSched
                              ? "border-dashed border-sky-300 bg-sky-50 text-sky-900 hover:bg-sky-100"
                              : "border-slate-200 bg-slate-100/80 text-slate-600 hover:bg-slate-200/70"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold">
                            <span>
                              {badge} • {formatTime(ext.scheduledAt)}
                            </span>
                            {ext.url && <ExternalLink className="h-2.5 w-2.5 shrink-0" />}
                          </div>
                          <p className="mt-0.5 truncate">{ext.title}</p>
                        </a>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Modal Detail & Ubah Jam */}
      {selectedPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          onClick={() => setSelectedPost(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="min-w-0 flex-1">
                <h2 className="font-bold text-slate-900">{selectedPost.file_name}</h2>
                <p className="mt-1.5 max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-2.5 text-xs leading-relaxed text-slate-700">
                  {selectedPost.global_caption || "(tanpa caption)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Platform Status List */}
              <div className="flex flex-wrap gap-1.5">
                {selectedPost.platform_jobs.map((job) => (
                  <span
                    key={job.id}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                      job.status === "published" || job.status === "scheduled_native"
                        ? "bg-emerald-100 text-emerald-800"
                        : job.status === "failed"
                        ? "bg-red-100 text-red-800"
                        : "bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    {getPlatformLabel(job.platform, selectedPost.post_type)}
                    {job.platform === "instagram_trial" ||
                    (job.platform === "instagram" && job.ig_trial_strategy)
                      ? ` (${job.ig_trial_strategy === "MANUAL" ? "Manual" : "Auto"})`
                      : ""}
                    : {job.status}
                  </span>
                ))}
              </div>

              {isPostDraggable(selectedPost) ? (
                <form onSubmit={handleSaveModalTime} className="space-y-3">
                  <div>
                    <label className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase text-slate-500">
                      <Clock className="h-3.5 w-3.5" />
                      Ubah Tanggal &amp; Jam Tayang (WIB)
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={modalDateTime}
                      onChange={(e) => setModalDateTime(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      Berlaku untuk semua platform yang statusnya masih <b>Queued / Failed</b>.
                    </p>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPost(null)}
                      className="rounded-lg border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={savingModal}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {savingModal && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                      Simpan Jadwal Baru
                    </button>
                  </div>
                </form>
              ) : (
                <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                  Semua platform pada konten ini sudah selesai tayang / dijadwalkan native, sehingga
                  jadwalnya sudah terkunci.
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
