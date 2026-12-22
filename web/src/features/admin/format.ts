// Numbers and dates of the panel, in pt-BR and in Brasília time.

const ZONE = "America/Sao_Paulo";
const DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const TIME = new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" });
const TIME_SECONDS = new Intl.DateTimeFormat("pt-BR", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit" });
const INT = new Intl.NumberFormat("pt-BR");
const DECIMAL = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export const count = (n: number) => INT.format(n);

/** "21/12/2026" for a moment (the day in Brasília). */
export const dayOfMoment = (iso: string) => DAY.format(new Date(iso));

/** "21/12" for a plain day (2026-12-21), with no time zone in the way. */
export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

export const clock = (date: Date) => TIME.format(date);
export const clockSeconds = (date: Date) => TIME_SECONDS.format(date);

/** The day of a moment in Brasília as 2026-12-21, to compare with another. */
const dayKey = (date: Date) => {
  const [d, m, y] = DAY.format(date).split("/");
  return `${y}-${m}-${d}`;
};

/** "Hoje, 14:20", "Ontem, 09:05", "18/12/2026"; "Sem acesso" for a person who never came back. */
export function lastSeen(iso: string | null, now: Date): string {
  if (!iso) return "Sem acesso";
  const at = new Date(iso);
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (dayKey(at) === dayKey(now)) return `Hoje, ${TIME.format(at)}`;
  if (dayKey(at) === dayKey(yesterday)) return `Ontem, ${TIME.format(at)}`;
  return DAY.format(at);
}

/** "512 KB", "38,4 MB", "1,2 GB": decimal units, as disks and hosts count them. */
export function bytes(value: number): string {
  if (value < 1000) return `${INT.format(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = value;
  let unit = -1;
  while (n >= 1000 && unit < units.length - 1) {
    n /= 1000;
    unit += 1;
  }
  return `${DECIMAL.format(n)} ${units[unit]}`;
}

/** 0.4213 → "42%"; "<1%" for what is not zero but would round to it. */
export function percent(ratio: number): string {
  const n = ratio * 100;
  return n > 0 && n < 1 ? "<1%" : `${Math.round(n)}%`;
}

/** 0.0042 → "0,4%" (error rates are small, so one decimal). */
export const rate = (ratio: number) => `${DECIMAL.format(ratio * 100)}%`;

export function millis(value: number): string {
  return value >= 1000 ? `${DECIMAL.format(value / 1000)} s` : `${INT.format(Math.round(value))} ms`;
}

/** 93784 s → "1 dia, 2 h" / "3 h 12 min" / "8 min". */
export function uptime(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days} ${days === 1 ? "dia" : "dias"}, ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${Math.max(minutes, 1)} min`;
}
