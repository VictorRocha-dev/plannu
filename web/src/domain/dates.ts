// Calendar helpers on plain ISO strings (YYYY-MM-DD, YYYY-MM). No time zones: a date is a day in Brasília.

export type IsoDate = string;
export type YearMonth = string;

export const pad2 = (n: number) => String(n).padStart(2, "0");

export const ym = (year: number, month: number): YearMonth => {
  const d = new Date(Date.UTC(year, month - 1, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
};

export const parseYm = (value: YearMonth) => {
  const [y, m] = value.split("-").map(Number);
  return { year: y, month: m };
};

export const addMonths = (value: YearMonth, n: number): YearMonth => {
  const { year, month } = parseYm(value);
  return ym(year, month + n);
};

export const daysInMonth = (value: YearMonth) => {
  const { year, month } = parseYm(value);
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
};

/** Day `day` of the month, clamped to its last day (31 → 28/29/30). */
export const dayOf = (value: YearMonth, day: number): IsoDate => `${value}-${pad2(Math.min(day, daysInMonth(value)))}`;

export const monthOf = (date: IsoDate): YearMonth => date.slice(0, 7);

/** Same day `n` months later, clamped to the end of the month (31/01 + 1 → 28/02). */
export const addMonthsToDate = (date: IsoDate, n: number): IsoDate => dayOf(addMonths(monthOf(date), n), Number(date.slice(8, 10)));

export const addDays = (date: IsoDate, n: number): IsoDate => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

export const firstDay = (value: YearMonth): IsoDate => `${value}-01`;
export const lastDay = (value: YearMonth): IsoDate => dayOf(value, 31);

/** Today in Brasília (UTC-3), as the app's notion of "today". */
export function todayIso(now = new Date()): IsoDate {
  const shifted = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return shifted.toISOString().slice(0, 10);
}

export const MONTH_NAMES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const MONTH_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

/** "2026-12" → "Dezembro 2026". */
export const monthLabel = (value: YearMonth) => {
  const { year, month } = parseYm(value);
  return `${MONTH_NAMES[month - 1]} ${year}`;
};

/** "2026-12" → "Dez/26". */
export const monthShort = (value: YearMonth) => {
  const { year, month } = parseYm(value);
  return `${MONTH_SHORT[month - 1]}/${String(year).slice(2)}`;
};

/** "2026-12-21" → "21/12/26" (list headers). */
export const shortDate = (date: IsoDate) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(2, 4)}`;

/** "2026-12-21" → "21/12/2026". */
export const brDate = (date: IsoDate) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** "1 Dez - 31 Dez" for a month. */
export const periodLabel = (value: YearMonth) => {
  const { month } = parseYm(value);
  return `1 ${MONTH_SHORT[month - 1]} - ${daysInMonth(value)} ${MONTH_SHORT[month - 1]}`;
};

/** Greeting by the hour in Brasília. */
export function greeting(now = new Date()) {
  const hour = (now.getUTCHours() + 21) % 24;
  if (hour >= 5 && hour < 12) return "Bom dia";
  if (hour >= 12 && hour < 18) return "Boa tarde";
  return "Boa noite";
}
