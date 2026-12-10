"use client";

import { Bold, Eraser, Italic, List } from "lucide-react";
import { applyBulletList, applyUnicodeStyle, type UnicodeStyle } from "@/lib/unicode-format";

interface TextFormatToolbarProps {
  textareaRef: () => HTMLTextAreaElement | null;
  value: string;
  onChange: (nextValue: string) => void;
}

export function applyFormatToTextarea(
  el: HTMLTextAreaElement | null,
  value: string,
  onChange: (nextValue: string) => void,
  action: UnicodeStyle | "bullet"
) {
  if (!el) return;
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;

  if (start === end) {
    if (action === "bullet") {
      const insert = start === 0 || value[start - 1] === "\n" ? "• " : "\n• ";
      const next = value.slice(0, start) + insert + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        el.focus();
        const pos = start + insert.length;
        el.setSelectionRange(pos, pos);
      });
    }
    return;
  }

  const selected = value.slice(start, end);
  const transformed =
    action === "bullet" ? applyBulletList(selected) : applyUnicodeStyle(selected, action);

  const next = value.slice(0, start) + transformed + value.slice(end);
  onChange(next);

  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start, start + transformed.length);
  });
}

export function TextFormatToolbar({ textareaRef, value, onChange }: TextFormatToolbarProps) {
  const run = (action: UnicodeStyle | "bullet") => {
    applyFormatToTextarea(textareaRef(), value, onChange, action);
  };

  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-1.5 py-1">
      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run("bold")}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold text-slate-700 hover:bg-white hover:text-indigo-700 hover:shadow-xs"
        title="Tebal / Bold (blok teks lalu klik, atau Ctrl+B)"
      >
        <Bold className="h-3.5 w-3.5" />
        <span>Bold</span>
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run("italic")}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs italic text-slate-700 hover:bg-white hover:text-indigo-700 hover:shadow-xs"
        title="Miring / Italic (blok teks lalu klik, atau Ctrl+I)"
      >
        <Italic className="h-3.5 w-3.5" />
        <span>Italic</span>
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run("boldItalic")}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold italic text-slate-700 hover:bg-white hover:text-indigo-700 hover:shadow-xs"
        title="Tebal Miring / Bold Italic"
      >
        <span>BI</span>
      </button>

      <span className="mx-0.5 h-4 w-px bg-slate-200" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run("bullet")}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-700 hover:bg-white hover:text-indigo-700 hover:shadow-xs"
        title="Bullet list (• )"
      >
        <List className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => run("plain")}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-white hover:text-slate-800 hover:shadow-xs"
        title="Kembalikan teks yang diblok ke huruf normal"
      >
        <Eraser className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Normal</span>
      </button>

      <span className="ml-auto hidden text-[10px] text-slate-400 sm:inline">
        Blok teks → klik Bold / Ctrl+B
      </span>
    </div>
  );
}
