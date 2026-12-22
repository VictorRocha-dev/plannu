// OFX statements: 1.x (SGML, header block, elements without closing tags) and 2.x (XML). Bank (BANKMSGSRSV1) and credit card
// (CREDITCARDMSGSRSV1) statements. Pure, no I/O.

import type { IsoDate } from "../dates";
import { isBalanceLine, type StatementLine } from "./statement";
import { decodeBytes, encodingFromName, parseAmountCents, type TextEncoding } from "./statement-text";

export type OfxStatement = {
  /** Which kind of statement the file holds; "unknown" when it has neither block. */
  kind: "bank" | "card" | "unknown";
  encoding: TextEncoding;
  currency: string | null;
  /** Period the bank says the file covers. */
  start: IsoDate | null;
  end: IsoDate | null;
  lines: StatementLine[];
  /** Lines left out (no date or amount, balance lines). */
  skipped: number;
};

export class OfxError extends Error {}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

const decodeEntities = (value: string) =>
  value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === "#") {
      const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[name.toLowerCase()] ?? whole;
  });

/** Charset the file declares: CHARSET/ENCODING of a 1.x header, or the XML prologue's encoding. */
export function declaredEncoding(head: string): TextEncoding | null {
  const xml = /<\?xml[^>]*encoding\s*=\s*["']([^"']+)["']/i.exec(head);
  if (xml) return encodingFromName(xml[1]);
  const encoding = /^\s*ENCODING\s*:\s*(\S+)/im.exec(head)?.[1];
  const charset = /^\s*CHARSET\s*:\s*(\S+)/im.exec(head)?.[1];
  if (encoding && /utf-?8|unicode/i.test(encoding)) return "utf-8";
  return encodingFromName(charset) ?? encodingFromName(encoding);
}

/** Value of the first `<TAG>` in a block: closed or not, up to the next tag or line break. */
function field(block: string, tag: string): string | null {
  const m = new RegExp(`<${tag}>([^<\\r\\n]*)`, "i").exec(block);
  if (!m) return null;
  const value = decodeEntities(m[1]).trim();
  return value || null;
}

/** OFX date "20261105", "20261105120000", "20261105120000.000[-3:BRT]" → the calendar day the bank wrote, without shifting zones. */
export function ofxDate(value: string | null): IsoDate | null {
  const m = /^(\d{4})(\d{2})(\d{2})/.exec(value?.trim() ?? "");
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1990 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > new Date(Date.UTC(y, mo, 0)).getUTCDate()) return null;
  return `${m[1]}-${m[2]}-${m[3]}`;
}

/** Types whose amount takes money out; used only when a file writes every amount without a sign. */
const DEBIT_TYPES = new Set(["DEBIT", "CHECK", "FEE", "SRVCHG", "ATM", "POS", "DIRECTDEBIT", "REPEATPMT", "CASH"]);

/** Transaction blocks: each `<STMTTRN>` up to its closing tag, the next one or the end of the list (some banks never close it). */
function transactionBlocks(body: string): string[] {
  const parts = body.split(/<STMTTRN>/i).slice(1);
  return parts.map((part) => part.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0]);
}

export function parseOfx(bytes: Uint8Array): OfxStatement {
  // The header is ASCII in every version: read it before choosing the decoder.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const { text, encoding } = decodeBytes(bytes, declaredEncoding(head));
  const start = text.search(/<OFX>/i);
  if (start < 0) throw new OfxError("Este arquivo não parece ser um OFX.");
  const body = text.slice(start);

  const kind = /<CREDITCARDMSGSRSV1>|<CCSTMTRS>/i.test(body) ? "card" : /<BANKMSGSRSV1>|<STMTRS>/i.test(body) ? "bank" : "unknown";
  const raw = transactionBlocks(body).map((block) => ({
    type: field(block, "TRNTYPE")?.toUpperCase() ?? null,
    date: ofxDate(field(block, "DTPOSTED") ?? field(block, "DTUSER")),
    amount: parseAmountCents(field(block, "TRNAMT") ?? "", "auto"),
    fitid: field(block, "FITID"),
    memo: field(block, "MEMO"),
    name: field(block, "NAME") ?? field(block, "PAYEE"),
    checknum: field(block, "CHECKNUM"),
  }));
  // Most banks sign the amounts; a few write them all positive and let TRNTYPE tell the direction.
  const unsigned = raw.some((r) => r.amount !== null && r.amount > 0 && r.type && DEBIT_TYPES.has(r.type)) && !raw.some((r) => r.amount !== null && r.amount < 0);

  const lines: StatementLine[] = [];
  let skipped = 0;
  raw.forEach((r, i) => {
    const description = describe(r.name, r.memo) || (r.checknum ? `Cheque ${r.checknum}` : r.type ?? "");
    if (!r.date || r.amount === null || isBalanceLine(description, r.amount)) {
      skipped++;
      return;
    }
    const amount = unsigned && r.type && DEBIT_TYPES.has(r.type) ? -Math.abs(r.amount) : r.amount;
    lines.push({ line: i + 1, date: r.date, description: description || "Sem descrição", amount_cents: amount, fitid: r.fitid });
  });

  return {
    kind,
    encoding,
    currency: field(body, "CURDEF"),
    start: ofxDate(field(body, "DTSTART")),
    end: ofxDate(field(body, "DTEND")),
    lines,
    skipped,
  };
}

/** NAME and MEMO together when they say different things; the one there is otherwise. */
function describe(name: string | null, memo: string | null): string {
  const n = name?.replace(/\s+/g, " ").trim() ?? "";
  const m = memo?.replace(/\s+/g, " ").trim() ?? "";
  if (!n) return m;
  if (!m) return n;
  const [ln, lm] = [n.toLowerCase(), m.toLowerCase()];
  if (lm.includes(ln)) return m;
  if (ln.includes(lm)) return n;
  return `${n} - ${m}`;
}

/** Whether the bytes look like an OFX file (any version). */
export const isOfx = (bytes: Uint8Array) => /OFXHEADER|<OFX>/i.test(new TextDecoder("latin1").decode(bytes.subarray(0, 4096)));
