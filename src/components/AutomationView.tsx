"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Webhook,
} from "lucide-react";
import type { AutomationLog, AutomationRule } from "@/lib/types";

export function AutomationView() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<AutomationRule[]>([]);
  const [logs, setLogs] = useState<AutomationLog[]>([]);
  const [webhookUrl, setWebhookUrl] = useState("");
  const [verifyToken, setVerifyToken] = useState("");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Form state
  const [name, setName] = useState("");
  const [triggerType, setTriggerType] = useState<"comment" | "dm">("comment");
  const [keywordsText, setKeywordsText] = useState("info, link, talent up");
  const [replyCommentText, setReplyCommentText] = useState(
    "Halo! Detail lengkapnya sudah kami kirim ke DM kamu ya 🙌"
  );
  const [dmText, setDmText] = useState(
    "Halo! Terima kasih sudah tertarik dengan Talent Up. Kamu bisa lihat detail program & tools karier kami di: https://nugrohoamdalportfolio.dpdns.org/"
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/automation");
      const data = (await res.json()) as {
        rules?: AutomationRule[];
        logs?: AutomationLog[];
        webhookUrl?: string;
        verifyToken?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Gagal memuat data Auto-Reply.");
      setRules(data.rules ?? []);
      setLogs(data.logs ?? []);
      setWebhookUrl(data.webhookUrl ?? "");
      setVerifyToken(data.verifyToken ?? "");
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

  async function handleCopy(label: string, value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 1500);
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const keywords = keywordsText
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);

      const res = await fetch("/api/automation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          trigger_type: triggerType,
          keywords,
          reply_comment_text: triggerType === "comment" ? replyCommentText : "",
          dm_text: dmText,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error || "Gagal membuat aturan.");

      setName("");
      setNotice({ type: "success", text: "Aturan Auto-Reply berhasil ditambahkan!" });
      await loadData();
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Gagal menyimpan aturan.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(rule: AutomationRule) {
    await fetch(`/api/automation/${rule.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !rule.is_active }),
    });
    await loadData();
  }

  async function handleDelete(id: string) {
    if (!confirm("Hapus aturan Auto-Reply ini?")) return;
    await fetch(`/api/automation/${id}`, { method: "DELETE" });
    await loadData();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Auto-Reply Komentar & DM Instagram
          </h1>
          <p className="text-sm text-slate-500">
            Balas komentar dan kirim DM otomatis berbasis kata kunci (gaya ManyChat, 100% gratis
            via Meta Official Webhook).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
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
          <span>{notice.text}</span>
        </div>
      )}

      {/* Meta Webhook Setup Info Box */}
      <div className="rounded-2xl border border-indigo-200 bg-indigo-50/60 p-5">
        <div className="flex items-start gap-3">
          <Webhook className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
          <div className="w-full space-y-2.5">
            <div>
              <h2 className="text-sm font-bold text-indigo-950">
                Hubungkan Webhook di Meta Developers (Sekali di Awal)
              </h2>
              <p className="text-xs text-indigo-800">
                Buka Meta Developers (App <b>Talent Up Hub</b>) → <b>Webhooks</b> → pilih{" "}
                <b>Instagram</b> → subscribe field <b>comments</b> &amp; <b>messages</b>, lalu
                masukkan Callback URL &amp; Verify Token berikut:
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase text-slate-400">
                    Callback URL
                  </span>
                  <code className="block truncate text-slate-800">{webhookUrl || "..."}</code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy("url", webhookUrl)}
                  className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  {copiedKey === "url" ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white px-3 py-2 text-xs">
                <div className="min-w-0">
                  <span className="block text-[10px] font-semibold uppercase text-slate-400">
                    Verify Token
                  </span>
                  <code className="block truncate text-slate-800">{verifyToken || "..."}</code>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy("token", verifyToken)}
                  className="shrink-0 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
                >
                  {copiedKey === "token" ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Create Rule Form */}
      <form
        onSubmit={handleCreateRule}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Plus className="h-4 w-4 text-indigo-600" />
          Buat Aturan Auto-Reply Baru
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
              Nama Aturan
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="misal: Kirim Link Talent Up"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
              Pemicu (Trigger)
            </label>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as "comment" | "dm")}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            >
              <option value="comment">Komentar di IG Reels / Post → Balas Komen + DM</option>
              <option value="dm">DM Masuk di Instagram → Balas DM Otomatis</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
              Kata Kunci (pisahkan koma)
            </label>
            <input
              type="text"
              value={keywordsText}
              onChange={(e) => setKeywordsText(e.target.value)}
              placeholder="info, link, harga (kosong = semua)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {triggerType === "comment" && (
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
                Balasan Komentar Publik (Opsional)
              </label>
              <textarea
                rows={3}
                value={replyCommentText}
                onChange={(e) => setReplyCommentText(e.target.value)}
                placeholder="Kosongkan jika hanya mau kirim DM tanpa balas komentar publik..."
                className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
          )}

          <div className={triggerType === "dm" ? "md:col-span-2" : ""}>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-500">
              {triggerType === "comment" ? "Pesan DM Otomatis ke Pengomentar" : "Pesan Balasan DM"}
            </label>
            <textarea
              rows={3}
              value={dmText}
              onChange={(e) => setDmText(e.target.value)}
              placeholder="Tulis pesan DM otomatis beserta link program/produkmu..."
              className="w-full rounded-lg border border-slate-300 p-2.5 text-sm focus:border-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bot className="h-4 w-4" />}
            Simpan Aturan
          </button>
        </div>
      </form>

      {/* Active Rules List */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">Daftar Aturan ({rules.length})</h2>
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Memuat aturan...
          </div>
        ) : rules.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Belum ada aturan Auto-Reply. Buat aturan pertamamu di form atas!
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {rules.map((rule) => (
              <div
                key={rule.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-slate-900">{rule.name}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          {rule.trigger_type === "comment" ? (
                            <MessageCircle className="h-3 w-3" />
                          ) : (
                            <Send className="h-3 w-3" />
                          )}
                          {rule.trigger_type === "comment" ? "Komentar IG" : "DM Masuk IG"}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                          Terkirim: {rule.hit_count}x
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggle(rule)}
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold transition ${
                          rule.is_active
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        {rule.is_active ? "Aktif" : "Nonaktif"}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(rule.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    <b>Kata kunci:</b>{" "}
                    {rule.keywords.length > 0 ? rule.keywords.join(", ") : "(Semua pesan/komentar)"}
                  </p>
                  {rule.reply_comment_text && (
                    <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-700">
                      <b>Balas Komen:</b> {rule.reply_comment_text}
                    </p>
                  )}
                  {rule.dm_text && (
                    <p className="rounded-lg bg-indigo-50/50 p-2 text-xs text-slate-700">
                      <b>Kirim DM:</b> {rule.dm_text}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Logs */}
      {logs.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-bold text-slate-900">Riwayat Auto-Reply Terbaru</h2>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Waktu</th>
                  <th className="px-4 py-2.5">Pengirim</th>
                  <th className="px-4 py-2.5">Pesan Masuk</th>
                  <th className="px-4 py-2.5">Aksi</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">
                      {new Intl.DateTimeFormat("id-ID", {
                        dateStyle: "short",
                        timeStyle: "short",
                      }).format(new Date(log.created_at))}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-slate-800">
                      {log.sender_username || "-"}
                    </td>
                    <td className="max-w-xs truncate px-4 py-2.5 text-slate-600">
                      {log.incoming_text}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700">{log.action_taken}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          log.status === "sent"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                        title={log.error_message || undefined}
                      >
                        {log.status === "sent" ? "Terkirim" : "Gagal"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
