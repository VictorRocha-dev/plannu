// Text pieces shared by the statement parsers (OFX and CSV): decoding, amounts, dates and descriptions. Pure, no I/O.

import type { IsoDate } from "../dates";

export type TextEncoding = "utf-8" | "utf-16le" | "windows-1252";

const utf8 = (bytes: Uint8Array) => new TextDecoder("utf-8", { fatal: true }).decode(bytes);
const latin = (bytes: Uint8Array) => new TextDecoder("windows-1252").decode(bytes);

/** Whether the bytes hold non-ASCII text that is valid UTF-8 (Latin-1 text almost never is). */
function looksUtf8(bytes: Uint8Array): boolean {
  if (!bytes.some((b) => b >= 0x80)) return false;
  try {
    utf8(bytes);
    return true;
  } catch {
    return false;
  }
}

/**
 * Decodes a file. `declared` is what the file says (OFX CHARSET/ENCODING header, XML prologue); banks get it wrong often enough
 * that the bytes win: a file declared Latin-1 that is valid UTF-8 is read as UTF-8, and a file declared UTF-8 that is not
 * falls back to windows-1252 (a superset of ISO-8859-1 used by Brazilian banks).
 */
export function decodeBytes(bytes: Uint8Array, declared: TextEncoding | null = null): { text: string; encoding: TextEncoding } {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return utf8OrLatin(bytes.subarray(3));
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: new TextDecoder("utf-16le").decode(bytes.subarray(2)), encoding: "utf-16le" };
  if (declared === "windows-1252" && !looksUtf8(bytes)) return { text: latin(bytes), encoding: "windows-1252" };
  return utf8OrLatin(bytes);
}

function utf8OrLatin(bytes: Uint8Array): { text: string; encoding: TextEncoding } {
  try {
    return { text: utf8(bytes), encoding: "utf-8" };
  } catch {
    return { text: latin(bytes), encoding: "windows-1252" };
  }
}

/** Maps a charset name to the decoder used. Unknown names: null (the bytes decide). */
export function encodingFromName(name: string | null | undefined): TextEncoding | null {
  const n = (name ?? "").trim().toLowerCase().replace(/[^a-z0-9]/g, "");
  if (!n || n === "none") return null;
  if (n === "utf8" || n === "unicode") return "utf-8";
  if (n === "1252" || n === "windows1252" || n === "cp1252" || n === "iso88591" || n === "latin1" || n === "8859" || n === "usascii" || n === "ascii") return "windows-1252";
  return null;
}

/**
 * Amount text → signed cents, or null. Accepts "1.234,56", "-12.50", "R$ -1.234,56", "(12,50)", "12,50-", "12,50 D" / "C".
 * `decimal` says which separator is the decimal one; "auto" takes the last separator when both appear, and a lone comma or dot.
 */
export function parseAmountCents(raw: string, decimal: "comma" | "dot" | "auto" = "auto"): number | null {
  let text = raw.trim().replace(/ /g, " ");
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  const suffix = /\s*([DC])$/i.exec(text);
  if (suffix) {
    if (suffix[1].toUpperCase() === "D") negative = !negative;
    text = text.slice(0, suffix.index);
  }
  text = text.replace(/R\$/gi, "").replace(/\s+/g, "");
  if (text.endsWith("-")) {
    negative = !negative;
    text = text.slice(0, -1);
  }
  if (text.startsWith("-")) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith("+")) text = text.slice(1);
  if (!/^[\d.,]+$/.test(text) || !/\d/.test(text)) return null;

  let sep: "," | "." | null;
  if (decimal === "comma") sep = ",";
  else if (decimal === "dot") sep = ".";
  else {
    const lastComma = text.lastIndexOf(",");
    const lastDot = text.lastIndexOf(".");
    sep = lastComma < 0 && lastDot < 0 ? null : lastComma > lastDot ? "," : ".";
    // "1.234.567" (dots only, more than one) is grouping, not a decimal.
    if (sep && text.split(sep).length > 2) sep = null;
  }
  const thousands = sep === "," ? "." : sep === "." ? "," : null;
  if (thousands) text = text.split(thousands).join("");
  else text = text.replace(/[.,]/g, "");
  const [whole, fraction = "", extra] = sep ? text.split(sep) : [text];
  if (extra !== undefined || !/^\d*$/.test(whole) || !/^\d*$/.test(fraction)) return null;
  const digits = (fraction + "000").slice(0, 3);
  let cents = Number(whole || "0") * 100 + Number(digits.slice(0, 2));
  if (Number(digits[2]) >= 5) cents += 1;
  if (!Number.isSafeInteger(cents)) return null;
  return negative && cents !== 0 ? -cents : cents;
}

const validDate = (y: number, m: number, d: number) => {
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
  return d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const iso = (y: number, m: number, d: number): IsoDate | null => (validDate(y, m, d) ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null);

export type DateFormat = "dmy" | "ymd";

/** "31/12/2026", "31-12-26", "31.12.2026" (dmy) or "2026-12-31", "2026-12-31T10:00:00", "20261231" (ymd) → ISO date. */
export function parseDateText(raw: string, format: DateFormat): IsoDate | null {
  const text = raw.trim();
  if (format === "ymd") {
    const m = /^(\d{4})[-/.]?(\d{2})[-/.]?(\d{2})(?:$|[T\s])/.exec(text);
    return m ? iso(Number(m[1]), Number(m[2]), Number(m[3])) : null;
  }
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:$|\s)/.exec(text);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  return iso(year, Number(m[2]), Number(m[1]));
}

/** The format that reads every non-empty sample, or null. */
export function guessDateFormat(samples: string[]): DateFormat | null {
  const filled = samples.map((s) => s.trim()).filter(Boolean);
  if (!filled.length) return null;
  for (const format of ["dmy", "ymd"] as const) if (filled.every((s) => parseDateText(s, format))) return format;
  return null;
}

export type Installment = { number: number; total: number };

const INSTALLMENT_PATTERNS = [
  /\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i,
  /\((\d{1,2})\s*\/\s*(\d{1,2})\)/,
  /\s(\d{2})\/(\d{2})\s*$/,
];

/** "PARC 02/10", "Parcela 2/10", "(2/10)" or a trailing " 02/10" → { 2, 10 }. */
export function installmentOf(description: string): Installment | null {
  for (const pattern of INSTALLMENT_PATTERNS) {
    const m = pattern.exec(description);
    if (!m) continue;
    const number = Number(m[1]);
    const total = Number(m[2]);
    if (number >= 1 && total >= 2 && total <= 72 && number <= total) return { number, total };
  }
  return null;
}

/** A payment of the bill as it shows on a card statement ("PAGAMENTO RECEBIDO", "Pagamento em 05 NOV", "PAGTO FATURA"). */
export function isCardPayment(description: string, amountCents: number): boolean {
  if (amountCents <= 0) return false;
  const d = foldText(description);
  return /\b(pagamento|pagto|pgto|pag)\b.*\b(recebido|efetuado|fatura|obrigado|em \d{1,2})\b/.test(d) || /^pagamento$/.test(d) || /\bpagamento (de|da) fatura\b/.test(d);
}

/** Lowercase, no accents, no punctuation, single spaces. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Words that say how money moved, not with whom: left out when comparing descriptions. */
const NOISE = new Set(
  "pix enviado enviada recebido recebida transf transferencia ted doc compra compras cartao debito credito pagamento pagto pgto pag boleto deb cred de da do das dos em para no na com por via elo visa master mastercard int parc parcela tit ltda sa me eireli app www com br".split(" "),
);

/** Meaningful words of a description: no installment marker, no digits, no noise words. */
export function descriptionWords(description: string): string[] {
  let text = description;
  for (const pattern of INSTALLMENT_PATTERNS) text = text.replace(pattern, " ");
  return foldText(text)
    .split(" ")
    .filter((w) => w.length >= 2 && !/\d/.test(w) && !NOISE.has(w));
}

/** Key used to find the category of past lançamentos: the first two meaningful words. */
export const descriptionKey = (description: string) => descriptionWords(description).slice(0, 2).join(" ");

/** Whether two descriptions talk about the same thing: one contains the other, or they share a third of their words. */
export function similarDescriptions(a: string, b: string): boolean {
  const wa = descriptionWords(a);
  const wb = descriptionWords(b);
  if (!wa.length || !wb.length) return false;
  const ja = wa.join(" ");
  const jb = wb.join(" ");
  if (ja.includes(jb) || jb.includes(ja)) return true;
  const sa = new Set(wa);
  const sb = new Set(wb);
  const shared = [...sa].filter((w) => sb.has(w) && w.length >= 3).length;
  const union = new Set([...sa, ...sb]).size;
  return shared > 0 && shared / union >= 1 / 3;
}

/** Description as it is saved: single spaces, at most 120 characters. */
export const cleanDescription = (value: string) => value.replace(/\s+/g, " ").trim().slice(0, 120);

/** Stable 53-bit string hash (cyrb53) in base 36: the same line always gets the same key. */
export function stableHash(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
