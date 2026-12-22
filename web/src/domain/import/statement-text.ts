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

/** Lowercase, no accents, no punctuation, single spaces. */
export function foldText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

