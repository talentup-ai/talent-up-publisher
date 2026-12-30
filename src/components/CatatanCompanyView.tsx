"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Link2,
  Loader2,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Trophy,
} from "lucide-react";

interface CatatanConfig {
  enabled: boolean;
  daily_post_limit: number;
  soft_sell_ratio: number;
  explore_ratio: number;
  bio_url: string;
  kpi_target_views: number;
  kpi_step_pct: number;
  kpi_level: number;
  ig_feed_enabled: boolean;
  ig_daily_limit: number;
  winning_patterns_json: string[];
  strategy_notes: string;
  last_evaluated_at: string | null;
}

interface ConnectedAccount {
  provider: string;
  account_name: string | null;
  expires_at: string | null;
}

interface AutoPostRow {
  id: string;
  post_date: string;
  pillar: string;
  content_mode: string;
  cta_mode: string;
  hook_pattern: string | null;
  post_format: string;
  permalink: string | null;
  root_text: string;
  replies_json: string[];
  views: number;
  likes: number;
  replies_count: number;
  reposts: number;
  quotes: number;
  engagement_score: number;
  is_winner: boolean;
  ig_media_id?: string | null;
  ig_permalink?: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
}

interface EvaluationRow {
  id: string;
  period_type: string;
  period_date: string;
  posts_count: number;
  avg_views: number;
  avg_engagement: number;
  kpi_target_before: number;
  kpi_target_after: number;
  kpi_leveled_up: boolean;
  report_summary: string;
  created_at: string;
}

export function CatatanCompanyView() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [posting, setPosting] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [sharingPostId, setSharingPostId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [config, setConfig] = useState<CatatanConfig>({
    enabled: false,
    daily_post_limit: 5,
    soft_sell_ratio: 0.2,
    explore_ratio: 0.2,
    bio_url: "https://nugrohoamdalportfolio.dpdns.org/bio/?utm_source=catatancompany&utm_medium=bio",
    kpi_target_views: 700,
    kpi_step_pct: 10,
    kpi_level: 1,
    ig_feed_enabled: false,
    ig_daily_limit: 2,
    winning_patterns_json: [],
    strategy_notes: "",
    last_evaluated_at: null,
  });
  const [connected, setConnected] = useState<ConnectedAccount | null>(null);
  const [igConnected, setIgConnected] = useState<ConnectedAccount | null>(null);
  const [posts, setPosts] = useState<AutoPostRow[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationRow[]>([]);
  const [envReady, setEnvReady] = useState<{ threads: boolean; meta?: boolean; gemini: boolean }>({
    threads: false,
    meta: false,
    gemini: false,
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/catatancompany");
      const data = (await res.json()) as {
        config?: CatatanConfig;
        connectedAccount?: ConnectedAccount | null;
        igConnectedAccount?: ConnectedAccount | null;
        posts?: AutoPostRow[];
        evaluations?: EvaluationRow[];
        envReady?: { threads: boolean; meta?: boolean; gemini: boolean };
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat data.");
      if (data.config) setConfig(data.config);
      setConnected(data.connectedAccount ?? null);
      setIgConnected(data.igConnectedAccount ?? null);
      setPosts(data.posts ?? []);
      setEvaluations(data.evaluations ?? []);
      if (data.envReady) setEnvReady(data.envReady);
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memuat data.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/catatancompany", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(config),
      });
      const data = (await res.json()) as { config?: CatatanConfig; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan.");
      if (data.config) setConfig(data.config);
      setNotice({ type: "success", text: "Konfigurasi @catatancompany berhasil disimpan." });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan konfigurasi.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handlePostNow() {
    setPosting(true);
    setNotice(null);
    try {
      const res = await fetch("/api/cron/catatancompany-post?force=1", { method: "POST" });
      const data = (await res.json()) as {
        ok?: boolean;
        permalink?: string | null;
        pillar?: string;
        contentMode?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memposting.");
      setNotice({
        type: "success",
        text: `Berhasil post (${data.pillar} • ${data.contentMode})!${data.permalink ? ` ${data.permalink}` : ""}`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal memposting.",
      });
    } finally {
      setPosting(false);
    }
  }

  async function handleEvaluateNow() {
    setEvaluating(true);
    setNotice(null);
    try {
      const res = await fetch("/api/cron/catatancompany-evaluate?period=daily", {
        method: "POST",
      });
      const rawText = await res.text();
      let data: {
        postsCount?: number;
        avgViews?: number;
        kpiLeveledUp?: boolean;
        kpiAfter?: number;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        throw new Error(
          `Server mengembalikan respons non-JSON (HTTP ${res.status}): ${rawText.slice(0, 120)}`
        );
      }
      if (!res.ok) throw new Error(data.error || `Gagal evaluasi (HTTP ${res.status}).`);
      setNotice({
        type: "success",
        text: `Evaluasi selesai: ${data.postsCount ?? 0} post disinkronkan (rata-rata ${data.avgViews ?? 0} views).${
          data.kpiLeveledUp ? ` KPI naik level ke ${data.kpiAfter}!` : ""
        }`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal evaluasi.",
      });
    } finally {
      setEvaluating(false);
    }
  }

  async function handleShareIg(postId: string) {
    setSharingPostId(postId);
    setNotice(null);
    try {
      const res = await fetch("/api/catatancompany/ig-share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postId }),
      });
      const data = (await res.json()) as { permalink?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal share ke IG Feed.");
      setNotice({
        type: "success",
        text: `Kartu berhasil dipublish ke IG Feed!${data.permalink ? ` ${data.permalink}` : ""}`,
      });
      await loadData();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal share ke IG Feed.",
      });
    } finally {
      setSharingPostId(null);
    }
  }

  const publishedPosts = posts.filter((p) => p.status === "published");
  const winnersCount = publishedPosts.filter((p) => p.is_winner).length;
  const avgViews =
    publishedPosts.length > 0
      ? Math.round(publishedPosts.reduce((s, p) => s + Number(p.views || 0), 0) / publishedPosts.length)
      : 0;

  if (loading) {
    return (
      <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white p-12 text-slate-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Memuat dashboard @catatancompany...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            @catatancompany — Auto Threads AI
          </h1>
          <p className="text-sm text-slate-500">
            Otomatisasi 100% Official Threads API: pola 80% menang / 20% eksperimen, sync insights,
            dan tangga KPI naik bertahap.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePostNow}
            disabled={posting || !connected}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            Post 1 Sekarang
          </button>
          <button
            type="button"
            onClick={handleEvaluateNow}
            disabled={evaluating || !connected}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {evaluating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Sync & Evaluasi
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {notice.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0" />
          )}
          <span className="break-all">{notice.text}</span>
        </div>
      )}

      {/* Connection Banner */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Threads:{" "}
              {connected ? (
                <span className="text-emerald-700">{connected.account_name || "@catatancompany"} (Connected)</span>
              ) : (
                <span className="text-amber-700">Belum terhubung</span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              Terpisah dari akun utama JustInCareer.
            </p>
          </div>
          <a
            href="/api/oauth/threads/start?account=catatancompany"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              envReady.threads
                ? "bg-slate-900 text-white hover:bg-slate-800"
                : "pointer-events-none bg-slate-200 text-slate-500"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {connected ? "Hubungkan Ulang" : "Connect Threads"}
          </a>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              IG Feed:{" "}
              {igConnected ? (
                <span className="text-emerald-700">{igConnected.account_name || "@catatancompany"} (Connected)</span>
              ) : (
                <span className="text-amber-700">Belum terhubung</span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              Auto-share kartu Newsprint &amp; Brick (terpisah dari @talent_up_id).
            </p>
          </div>
          <a
            href="/api/oauth/meta/start?account=catatancompany"
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              envReady.meta
                ? "bg-[#B84A2E] text-white hover:bg-[#9E3C23]"
                : "pointer-events-none bg-slate-200 text-slate-500"
            }`}
          >
            <Link2 className="h-3.5 w-3.5" />
            {igConnected ? "Hubungkan Ulang" : "Connect IG Feed"}
          </a>
        </div>
      </div>

      {/* KPI Ladder Cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Trophy className="h-3.5 w-3.5 text-amber-500" /> Level KPI
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">Lv. {config.kpi_level}</p>
          <p className="text-xs text-slate-500">Naik +{config.kpi_step_pct}% tiap tercapai</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <BarChart3 className="h-3.5 w-3.5 text-indigo-500" /> Target Impresi
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{config.kpi_target_views}</p>
          <p className="text-xs text-slate-500">Rata-rata saat ini: {avgViews}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Send className="h-3.5 w-3.5 text-emerald-500" /> Post Published
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{publishedPosts.length}</p>
          <p className="text-xs text-slate-500">Batas: {config.daily_post_limit}/hari</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Sparkles className="h-3.5 w-3.5 text-violet-500" /> Post Pemenang
          </div>
          <p className="mt-1 text-2xl font-bold text-slate-900">{winnersCount}</p>
          <p className="text-xs text-slate-500">Pool pola 80% exploit</p>
        </div>
      </div>

      {/* Config Form */}
      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Pengaturan Agen Otomatis</h2>
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={config.enabled}
              onChange={(e) => setConfig({ ...config, enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Auto-Posting Aktif
          </label>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Batas Post / Hari (1–20)
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={config.daily_post_limit}
              onChange={(e) =>
                setConfig({ ...config, daily_post_limit: Number(e.target.value || 5) })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Rasio Soft-Sell (0.0 – 1.0)
            </label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={1}
              value={config.soft_sell_ratio}
              onChange={(e) =>
                setConfig({ ...config, soft_sell_ratio: Number(e.target.value ?? 0.2) })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Rasio Eksperimen / Explore (0.2 = 20%)
            </label>
            <input
              type="number"
              step={0.05}
              min={0}
              max={1}
              value={config.explore_ratio}
              onChange={(e) =>
                setConfig({ ...config, explore_ratio: Number(e.target.value ?? 0.2) })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Target KPI Views Awal
            </label>
            <input
              type="number"
              min={50}
              value={config.kpi_target_views}
              onChange={(e) =>
                setConfig({ ...config, kpi_target_views: Number(e.target.value || 700) })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Kenaikan KPI per Level (%)
            </label>
            <input
              type="number"
              min={5}
              max={50}
              value={config.kpi_step_pct}
              onChange={(e) =>
                setConfig({ ...config, kpi_step_pct: Number(e.target.value || 15) })
              }
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">Link Tujuan Bio</label>
            <input
              type="text"
              value={config.bio_url}
              onChange={(e) => setConfig({ ...config, bio_url: e.target.value })}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 md:grid-cols-2">
          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold text-slate-800">
            <input
              type="checkbox"
              checked={config.ig_feed_enabled}
              onChange={(e) => setConfig({ ...config, ig_feed_enabled: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 text-[#B84A2E] focus:ring-[#B84A2E]"
            />
            Auto-Share Kartu ke Instagram Feed @catatancompany
          </label>
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-700">Batas Kartu IG / Hari:</label>
            <input
              type="number"
              min={0}
              max={10}
              value={config.ig_daily_limit}
              onChange={(e) =>
                setConfig({ ...config, ig_daily_limit: Number(e.target.value ?? 2) })
              }
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Catatan Strategi (dibaca AI sebelum menulis setiap post)
          </label>
          <textarea
            rows={2}
            value={config.strategy_notes}
            onChange={(e) => setConfig({ ...config, strategy_notes: e.target.value })}
            placeholder="Contoh: Minggu ini fokus lebih banyak ke realita interview & CV fresh graduate."
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Simpan Konfigurasi
          </button>
        </div>
      </form>

      {/* Winning Patterns + Latest Evaluations */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Pola Pemenang Aktif (Pool 80%)</h3>
          {config.winning_patterns_json.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">
              Belum ada pola pemenang. Setelah minimal 2–3 post berjalan dan kamu klik Sync &
              Evaluasi, AI otomatis mengekstrak pola terbaiknya di sini.
            </p>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-700">
              {config.winning_patterns_json.map((p, idx) => (
                <li key={idx}>{p}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900">Evaluasi Terakhir</h3>
          {evaluations.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">Belum ada laporan evaluasi.</p>
          ) : (
            <div className="mt-2 space-y-2">
              {evaluations.slice(0, 3).map((ev) => (
                <div key={ev.id} className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
                  <p className="font-semibold text-slate-900">
                    {ev.period_date} ({ev.period_type}) • {ev.avg_views} avg views
                    {ev.kpi_leveled_up ? ` → Lv UP ke ${ev.kpi_target_after}!` : ""}
                  </p>
                  <p className="mt-1">{ev.report_summary}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Posts */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-sm font-bold text-slate-900">Riwayat Post Terbaru ({posts.length})</h3>
        {posts.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            Belum ada post. Hubungkan akun @catatancompany lalu klik &ldquo;Post 1 Sekarang&rdquo;
            untuk tes pertama.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {posts.map((post) => (
              <div
                key={post.id}
                className="rounded-xl border border-slate-200 p-3.5 text-xs text-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                      {post.pillar}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        post.content_mode === "exploit_80"
                          ? "bg-indigo-50 text-indigo-700"
                          : "bg-amber-50 text-amber-700"
                      }`}
                    >
                      {post.content_mode === "exploit_80" ? "80% Win" : "20% Test"}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        post.cta_mode === "soft_sell"
                          ? "bg-violet-50 text-violet-700"
                          : "bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      {post.cta_mode === "soft_sell" ? "Soft-Sell" : "Organic"}
                    </span>
                    {post.is_winner && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                        Winner
                      </span>
                    )}
                    {post.status === "failed" && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700">
                        Failed
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-slate-500">
                    <span>{post.views} views</span>
                    <span>{post.likes} likes</span>
                    <span>{post.replies_count} replies</span>
                    <span>{post.reposts} reposts</span>
                    {post.permalink && (
                      <a
                        href={post.permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:underline"
                      >
                        Threads <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    <a
                      href={`/api/catatancompany/card/${post.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#9E3C23] hover:underline"
                    >
                      Kartu IG
                    </a>
                    {post.ig_permalink ? (
                      <a
                        href={post.ig_permalink}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        IG Live <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      igConnected &&
                      post.status === "published" && (
                        <button
                          type="button"
                          onClick={() => void handleShareIg(post.id)}
                          disabled={sharingPostId === post.id}
                          className="rounded bg-[#B84A2E] px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-[#9E3C23] disabled:opacity-50"
                        >
                          {sharingPostId === post.id ? "Posting..." : "Post ke IG"}
                        </button>
                      )
                    )}
                  </div>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{post.root_text}</p>
                {post.replies_json?.length > 0 && (
                  <p className="mt-1 text-slate-500">
                    +{post.replies_json.length} reply bersambung
                  </p>
                )}
                {post.error_message && (
                  <p className="mt-1 font-medium text-red-600">{post.error_message}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
