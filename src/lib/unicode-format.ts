/**
 * Konversi teks ke Unicode Mathematical Sans-Serif (Bold, Italic, Bold Italic)
 * agar tampil tebal/miring asli di LinkedIn, Threads, Instagram, Facebook, & TikTok.
 */

const NORMAL_UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const NORMAL_LOWER = "abcdefghijklmnopqrstuvwxyz";
const NORMAL_DIGIT = "0123456789";

const BOLD_UPPER = Array.from("𝗔𝗕𝗖𝗗𝗘𝗙𝗚𝗛𝗜𝗝𝗞𝗟𝗠𝗡𝗢𝗣𝗤𝗥𝗦𝗧𝗨𝗩𝗪𝗫𝗬𝗭");
const BOLD_LOWER = Array.from("𝗮𝗯𝗰𝗱𝗲𝗳𝗴𝗵𝗶𝗷𝗸𝗹𝗺𝗻𝗼𝗽𝗾𝗿𝘀𝘁𝘂𝘃𝘄𝘅𝘆𝘇");
const BOLD_DIGIT = Array.from("𝟬𝟭𝟮𝟯𝟰𝟱𝟲𝟳𝟴𝟵");

const ITALIC_UPPER = Array.from("𝘈𝘉𝘊𝘋𝘌𝘍𝘎𝘏𝘐𝘑𝘒𝘓𝘔𝘕𝘖𝘗𝘘𝘙𝘚𝘛𝘜𝘝𝘞𝘟𝘠𝘡");
const ITALIC_LOWER = Array.from("𝘢𝘣𝘤𝘥𝘦𝘧𝘨𝘩𝘪𝘫𝘬𝘭𝘮𝘯𝘰𝘱𝘲𝘳𝘴𝘵𝘶𝘷𝘸𝘹𝘺𝘻");

const BOLD_ITALIC_UPPER = Array.from("𝘼𝘽𝘾𝘿𝙀𝙁𝙂𝙃𝙄𝙅𝙆𝙇𝙈𝙉𝙊𝙋𝙌𝙍𝙎𝙏𝙐𝙑𝙒𝙓𝙔𝙕");
const BOLD_ITALIC_LOWER = Array.from("𝙖𝙗𝙘𝙙𝙚𝙛𝙜𝙝𝙞𝙟𝙠𝙡𝙢𝙣𝙤𝙥𝙦𝙧𝙨𝙩𝙪𝙫𝙬𝙭𝙮𝙯");

// Peta balik semua karakter Unicode stylish -> huruf ASCII biasa
const REVERSE_MAP = new Map<string, string>();
for (let i = 0; i < 26; i++) {
  REVERSE_MAP.set(BOLD_UPPER[i], NORMAL_UPPER[i]);
  REVERSE_MAP.set(BOLD_LOWER[i], NORMAL_LOWER[i]);
  REVERSE_MAP.set(ITALIC_UPPER[i], NORMAL_UPPER[i]);
  REVERSE_MAP.set(ITALIC_LOWER[i], NORMAL_LOWER[i]);
  REVERSE_MAP.set(BOLD_ITALIC_UPPER[i], NORMAL_UPPER[i]);
  REVERSE_MAP.set(BOLD_ITALIC_LOWER[i], NORMAL_LOWER[i]);
}
for (let i = 0; i < 10; i++) {
  REVERSE_MAP.set(BOLD_DIGIT[i], NORMAL_DIGIT[i]);
}

export type UnicodeStyle = "bold" | "italic" | "boldItalic" | "plain";

export function toPlainAscii(text: string): string {
  return Array.from(text)
    .map((ch) => REVERSE_MAP.get(ch) ?? ch)
    .join("");
}

export function applyUnicodeStyle(text: string, style: UnicodeStyle): string {
  const plain = toPlainAscii(text);
  if (style === "plain") return plain;

  const converted = Array.from(plain)
    .map((ch) => {
      const uIdx = NORMAL_UPPER.indexOf(ch);
      if (uIdx !== -1) {
        if (style === "bold") return BOLD_UPPER[uIdx];
        if (style === "italic") return ITALIC_UPPER[uIdx];
        return BOLD_ITALIC_UPPER[uIdx];
      }
      const lIdx = NORMAL_LOWER.indexOf(ch);
      if (lIdx !== -1) {
        if (style === "bold") return BOLD_LOWER[lIdx];
        if (style === "italic") return ITALIC_LOWER[lIdx];
        return BOLD_ITALIC_LOWER[lIdx];
      }
      const dIdx = NORMAL_DIGIT.indexOf(ch);
      if (dIdx !== -1 && (style === "bold" || style === "boldItalic")) {
        return BOLD_DIGIT[dIdx];
      }
      return ch;
    })
    .join("");

  // Toggle: kalau teks yang diblok sudah persis dalam gaya tersebut, kembalikan ke normal
  return converted === text ? plain : converted;
}

export function applyBulletList(text: string): string {
  return text
    .split("\n")
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith("• ")) return line.replace(/^(\s*)• /, "$1");
      return `• ${trimmed}`;
    })
    .join("\n");
}
