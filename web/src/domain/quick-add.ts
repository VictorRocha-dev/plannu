import { addDays, addMonths, daysInMonth, monthOf, pad2, ym, type IsoDate } from "./dates";

// "Dentista sexta 14h" → title, date and time. Pure, pt-BR only.

type QuickAdd = { title: string; date: IsoDate; time: string; repeat: "none" | "weekly" };
export type QuickAddResult = { ok: true; value: QuickAdd } | { ok: false; error: string };

export const DEFAULT_TIME = "09:00";

const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"];
const MONTHS = ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

/** 0 = Sunday. */
export const weekdayOf = (date: IsoDate) => new Date(`${date}T00:00:00Z`).getUTCDay();

/** The next `weekday` after `today`; on that same weekday, the one a week later ("hoje" covers today). */
export const nextWeekday = (today: IsoDate, weekday: number): IsoDate => addDays(today, ((weekday - weekdayOf(today) + 6) % 7) + 1);

/** Lowercase without accents, keeping every character at its original index. */
const fold = (text: string) => Array.from({ length: text.length }, (_, i) => text[i].normalize("NFD")[0].toLowerCase()).join("");

type Match<T> = { start: number; end: number; value: T };
type DateHit = { date: IsoDate | null; weekly?: boolean };

const isReal = (year: number, month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(ym(year, month));

/** A day and month without a year: the next time it happens. Null when no calendar has it (31/02). */
function nextDayMonth(today: IsoDate, day: number, month: number): IsoDate | null {
  const year = Number(today.slice(0, 4));
  // Eight years reach the next 29/02 even across a century without a leap day.
  for (let y = year; y <= year + 8; y++) {
    const date = `${y}-${pad2(month)}-${pad2(day)}`;
    if (isReal(y, month, day) && date >= today) return date;
  }
  return null;
}

const fullDate = (year: number, month: number, day: number): IsoDate | null => (isReal(year, month, day) ? `${year}-${pad2(month)}-${pad2(day)}` : null);

/** "dia 20": this month, or the next one that has the day when it already passed. */
function nextMonthDay(today: IsoDate, day: number): IsoDate | null {
  if (day < 1 || day > 31) return null;
  for (let i = 0; ; i++) {
    const month = addMonths(monthOf(today), i);
    const date = `${month}-${pad2(day)}`;
    if (day <= daysInMonth(month) && date >= today) return date;
  }
}

const PREPOSITION = String.raw`(?:(?:n[ao]|em|para|pra|nest[ae]|ness[ae]|ate)\s+)?`;
/** "segunda via", "quarta parcela": ordinals, not days. */
const NOT_ORDINAL = String.raw`(?!\s+(?:via|vez|parcela|parte|dose|chamada|fase|etapa)\b)`;

/** Tried in order; patterns run on folded text. */
const DATE_RULES: [RegExp, (m: RegExpExecArray, today: IsoDate) => DateHit][] = [
  [/\bdepois de amanha\b/, (_, today) => ({ date: addDays(today, 2) })],
  [/\bamanha\b/, (_, today) => ({ date: addDays(today, 1) })],
  [/\bhoje\b/, (_, today) => ({ date: today })],
  [
    new RegExp(String.raw`\b${PREPOSITION}(?:dia\s+)?(\d{1,2})/(\d{1,2})(?:/(\d{4}|\d{2}))?(?![\d/])`),
    (m, today) => {
      const [day, month] = [Number(m[1]), Number(m[2])];
      if (!m[3]) return { date: nextDayMonth(today, day, month) };
      return { date: fullDate(m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), month, day) };
    },
  ],
  [
    new RegExp(String.raw`\b${PREPOSITION}(?:dia\s+)?(\d{1,2})\s+de\s+(${MONTHS.join("|")})(?:\s+de\s+(\d{4}))?\b`),
    (m, today) => {
      const [day, month] = [Number(m[1]), MONTHS.indexOf(m[2]) + 1];
      return { date: m[3] ? fullDate(Number(m[3]), month, day) : nextDayMonth(today, day, month) };
    },
  ],
  [new RegExp(String.raw`\b${PREPOSITION}dia\s+(\d{1,2})\b`), (m, today) => ({ date: nextMonthDay(today, Number(m[1])) })],
  [
    new RegExp(String.raw`\b${PREPOSITION}(?:(tod[ao]s?(?:\s+[ao]s)?)\s+)?(?:(?:proxim[ao]|prox\.?)\s+)?(${WEEKDAYS.join("|")})s?(?:[\s-]feiras?)?(?:\s+que\s+vem)?\b${NOT_ORDINAL}`),
    (m, today) => {
      const weekday = WEEKDAYS.indexOf(m[2]);
      // A weekly series may start today; a single "sexta" said on a Friday means the next one.
      if (m[1]) return { date: weekday === weekdayOf(today) ? today : nextWeekday(today, weekday), weekly: true };
      return { date: nextWeekday(today, weekday) };
    },
  ],
];

function findDate(text: string, today: IsoDate): Match<DateHit> | null {
  for (const [pattern, read] of DATE_RULES) {
    const m = pattern.exec(text);
    if (m) return { start: m.index, end: m.index + m[0].length, value: read(m, today) };
  }
  return null;
}

const PERIOD = String.raw`(?:\s+da\s+(manha|tarde|noite))?`;
/** 14h, 14h30, 14hs, 9:15, 9 horas, each with an optional "às" before and "da tarde" after. */
const CLOCK = new RegExp(String.raw`\b(?:(as)\s+)?(\d{1,2})(?:(?::|\s?h)(\d{2})(?:h|min)?|\s?(?:hrs|hs|horas|hora|h))${PERIOD}(?![\w:])`, "g");
/** "às 9", with no unit. */
const BARE = new RegExp(String.raw`\bas\s+(\d{1,2})(\s+e\s+meia)?${PERIOD}(?![\w:/])`, "g");
const NOON = /\b(?:ao\s+)?meio[\s-]dia\b/;

function toTime(hour: number, minute: number, period?: string) {
  const h = hour < 12 && (period === "tarde" || period === "noite") ? hour + 12 : hour;
  return h <= 23 && minute <= 59 ? `${pad2(h)}:${pad2(minute)}` : null;
}

function findTime(text: string, original: string): Match<string> | null {
  const found: (Match<string> & { explicit: boolean })[] = [];
  for (const m of text.matchAll(CLOCK)) {
    const value = toTime(Number(m[2]), Number(m[3] ?? 0), m[4]);
    if (value) found.push({ start: m.index, end: m.index + m[0].length, value, explicit: Boolean(m[1]) });
  }
  for (const m of text.matchAll(BARE)) {
    // Without the accent, "as 9 caixas" is an article: only take it at the end of a phrase.
    const accented = original[m.index].toLowerCase() !== "a";
    const atEnd = /^ *(?:$|[,.;\n])/.test(text.slice(m.index + m[0].length));
    const value = accented || m[3] || atEnd ? toTime(Number(m[1]), m[2] ? 30 : 0, m[3]) : null;
    if (value) found.push({ start: m.index, end: m.index + m[0].length, value, explicit: true });
  }
  const noon = NOON.exec(text);
  if (noon) found.push({ start: noon.index, end: noon.index + noon[0].length, value: "12:00", explicit: true });
  // "Curso 4h sexta às 14h": the one said with "às" wins; otherwise the last one.
  return found.find((f) => f.explicit) ?? found.at(-1) ?? null;
}

/** Blanks a stretch with line breaks, which also count as the end of a phrase. */
const cut = (text: string, m: { start: number; end: number }) => text.slice(0, m.start) + "\n".repeat(m.end - m.start) + text.slice(m.end);

export function parseQuickAdd(input: string, today: IsoDate): QuickAddResult {
  let original = input.normalize("NFC").replace(/\s+/g, " ").trim();
  let text = fold(original);

  const day = findDate(text, today);
  if (day) {
    if (!day.value.date) return { ok: false, error: `Data inválida: "${original.slice(day.start, day.end)}".` };
    original = cut(original, day);
    text = cut(text, day);
  }
  const clock = findTime(text, original);
  if (clock) original = cut(original, clock);

  const title = original
    .replace(/\s+/g, " ")
    .replace(/^[\s,;.–-]+|[\s,;–-]+$/g, "")
    .replace(/\s+([,;])/g, "$1");
  if (!title) return { ok: false, error: "Escreva o que é o compromisso." };
  return { ok: true, value: { title, date: day?.value.date ?? today, time: clock?.value ?? DEFAULT_TIME, repeat: day?.value.weekly ? "weekly" : "none" } };
}
