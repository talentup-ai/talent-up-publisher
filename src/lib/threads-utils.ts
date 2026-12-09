/**
 * Memecah tulisan panjang menjadi beberapa utas Threads (maks 500 karakter per post)
 * secara rapi mengikuti batas paragraf, baris baru, kalimat, atau spasi.
 */
export function splitIntoThreadChunks(rawText: string, maxLen = 490): string[] {
  const text = rawText.trim();
  if (!text) return [""];
  if (text.length <= maxLen) return [text];

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks: string[] = [];
  let current = "";

  const pushCurrent = () => {
    if (current.trim()) {
      chunks.push(current.trim());
      current = "";
    }
  };

  const splitLongBlock = (block: string) => {
    // Pecah berdasarkan baris tunggal atau akhir kalimat
    const pieces = block.split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
    for (const piece of pieces) {
      if (piece.length > maxLen) {
        // Fallback pecah per kata jika satu kalimat sangat panjang
        const words = piece.split(/\s+/);
        for (const w of words) {
          const candidate = current ? `${current} ${w}` : w;
          if (candidate.length <= maxLen) {
            current = candidate;
          } else {
            pushCurrent();
            current = w.slice(0, maxLen);
          }
        }
      } else {
        const candidate = current ? `${current} ${piece}` : piece;
        if (candidate.length <= maxLen) {
          current = candidate;
        } else {
          pushCurrent();
          current = piece;
        }
      }
    }
  };

  for (const para of paragraphs) {
    if (!current) {
      if (para.length <= maxLen) {
        current = para;
      } else {
        splitLongBlock(para);
      }
    } else if (`${current}\n\n${para}`.length <= maxLen) {
      current = `${current}\n\n${para}`;
    } else {
      pushCurrent();
      if (para.length <= maxLen) {
        current = para;
      } else {
        splitLongBlock(para);
      }
    }
  }

  pushCurrent();
  return chunks.length > 0 ? chunks : [text.slice(0, maxLen)];
}
