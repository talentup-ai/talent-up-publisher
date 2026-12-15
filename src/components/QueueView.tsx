"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { JobStatus, PostWithJobs } from "@/lib/types";
import { getPlatformLabel } from "@/lib/types";

const STATUS_STYLES: Record<JobStatus, { label: string; className: string }> = {
  queued: { label: "Queued", className: "bg-slate-100 text-slate-700" },
  processing: { label: "Processing", className: "bg-amber-100 text-amber-800" },
  scheduled_native: { label: "Scheduled Native", className: "bg-indigo-100 text-indigo-800" },
  published: { label: "Published", className: "bg-emerald-100 text-emerald-800" },
  sent_to_draft: { label: "Sent to Draft", className: "bg-sky-100 text-sky-800" },
  failed: { label: "Failed", className: "bg-red-100 text-red-800" },
};

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(iso));
}

export function QueueView() {
  const [posts, setPosts] = useState<PostWithJobs[]>([]);
  const [loading, setLoading] = useState(true);
  const [runningCron, setRunningCron] = useState(false);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/posts");
      const data = (await res.json()) as { posts?: PostWithJobs[]; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal memuat queue.");
      setPosts(data.posts ?? []);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Gagal memuat data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPosts();
  }, [loadPosts]);

  async function handleRunWorkerNow() {
    setRunningCron(true);
    setMessage(null);
    try {
      const res = await fetch("/api/cron/publish", { method: "POST" });
      const data = (await res.json()) as { processed?: number; error?: string };
      if (!res.ok) throw new Error(data.error || "Worker gagal dijalankan.");
      setMessage(`Worker selesai dijalankan: ${data.processed ?? 0} job diproses.`);
      await loadPosts();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Worker gagal.");
    } finally {
      setRunningCron(false);
    }
  }

  async function handleRetry(jobId: string) {
    setRetryingJobId(jobId);
    setMessage(null);
    try {
      const res = await fetch(`/api/jobs/${jobId}/retry`, { method: "POST" });
      const data = (await res.json()) as { ok?: boolean; status?: string; error?: string };
      if (!res.ok) {
        setMessage(`Retry gagal: ${data.error || "unknown error"}`);
      } else {
        setMessage(`Retry berhasil (${data.status}).`);
      }
      await loadPosts();
    } finally {
      setRetryingJobId(null);
    }
  }

  async function handleDeletePost(postId: string) {
    if (!confirm("Hapus video ini dari antrean & hapus file sementara di Supabase Storage?")) return;
    await fetch(`/api/posts/${postId}`, { method: "DELETE" });
    await loadPosts();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Queue & History</h1>
          <p className="text-sm text-slate-500">
            Pantau status publikasi di setiap platform. GitHub Actions Cron otomatis memproses
            antrean setiap 15 menit.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadPosts()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            disabled={runningCron}
            onClick={handleRunWorkerNow}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {runningCron ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Play className="h-4 w-4" />
            )}
            Run Worker Now
          </button>
        </div>
      </div>

      {message && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-800">
          {message}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin" />
          Memuat antrean...
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
          <CalendarClock className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="font-semibold text-slate-700">Belum ada video dijadwalkan</p>
          <p className="mt-1 text-sm text-slate-500">
            Buka menu Batch Upload untuk menjadwalkan video pertamamu.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <div
              key={post.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-slate-900">{post.file_name}</h2>
                    {post.post_type === "image" && (
                      <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700">
                        {(post.media_items?.length ?? 1) > 1
                          ? `Carousel (${post.media_items?.length} slide)`
                          : "Single Image"}
                      </span>
                    )}
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                      Jadwal: {formatDateTime(post.scheduled_at)}
                    </span>
                    {post.r2_deleted_at && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3 w-3" />
                        File sementara sudah dibersihkan
                      </span>
                    )}
                  </div>
                  <div className="mt-2 rounded-xl bg-slate-50/80 p-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                        Copywriting / Caption
                      </span>
                      {post.global_caption && (
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(post.global_caption);
                            setCopiedPostId(post.id);
                            setTimeout(() => setCopiedPostId(null), 1500);
                          }}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-500 hover:bg-slate-200/70 hover:text-slate-800"
                        >
                          {copiedPostId === post.id ? (
                            <>
                              <Check className="h-3 w-3 text-emerald-600" />
                              Tersalin
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" />
                              Copy
                            </>
                          )}
                        </button>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                      {post.global_caption || "(tanpa caption utama)"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleDeletePost(post.id)}
                  className="inline-flex items-center gap-1 self-start rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              </div>

              {/* Per-Platform Status Grid */}
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
                {post.platform_jobs.map((job) => {
                  const style = STATUS_STYLES[job.status] || STATUS_STYLES.queued;
                  return (
                    <div
                      key={job.id}
                      className="flex flex-col justify-between rounded-xl border border-slate-200 bg-slate-50/70 p-3"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-800">
                            {getPlatformLabel(job.platform, post.post_type)}
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${style.className}`}
                          >
                            {style.label}
                          </span>
                        </div>

                        {(job.platform === "instagram_trial" ||
                          (job.platform === "instagram" && job.ig_trial_strategy)) && (
                          <span className="mt-1 inline-block rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700">
                            Trial Reel ({job.ig_trial_strategy === "MANUAL" ? "Manual" : "Auto"})
                          </span>
                        )}

                        {job.platform === "instagram" && job.ig_collab_username && (
                          <p className="mt-1 text-[11px] text-slate-500">
                            Collab: @{job.ig_collab_username}
                          </p>
                        )}

                        {job.error_message && (
                          <div className="mt-2 flex items-start gap-1 rounded-lg bg-red-50 p-2 text-[11px] text-red-700">
                            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                            <span className="break-words">{job.error_message}</span>
                          </div>
                        )}
                      </div>

                      <div className="mt-3 flex items-center justify-between gap-2">
                        {job.external_url ? (
                          <a
                            href={job.external_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                          >
                            Lihat Post
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {job.published_at ? formatDateTime(job.published_at) : "Menunggu"}
                          </span>
                        )}

                        {(job.status === "failed" ||
                          job.status === "queued" ||
                          job.status === "processing" ||
                          (job.platform === "portfolio_article" && job.status === "published")) && (
                          <button
                            type="button"
                            disabled={retryingJobId === job.id}
                            onClick={() => handleRetry(job.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200 hover:bg-slate-100 disabled:opacity-50"
                            title={
                              job.platform === "portfolio_article" && job.status === "published"
                                ? "Kirim ulang slug yang sama untuk melengkapi social_links"
                                : job.status === "queued"
                                ? "Langsung upload & publish sekarang tanpa menunggu jadwal"
                                : undefined
                            }
                          >
                            {retryingJobId === job.id ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            {job.status === "failed" || job.status === "processing"
                              ? "Retry"
                              : job.platform === "portfolio_article" && job.status === "published"
                              ? "Sync Links"
                              : "Post Now"}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
