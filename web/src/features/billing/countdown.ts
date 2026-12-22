const DAY = 86400;
const two = (n: number) => String(n).padStart(2, "0");

export interface TimeLeft {
  /** "29:41", "03:12:09" or "365 dias". */
  text: string;
  over: boolean;
  /** A day or more: the days are enough, no need to watch the seconds. */
  far: boolean;
}

/** How long a Pix code still works. */
export function countdownOf(leftSeconds: number): TimeLeft {
  const left = Math.max(0, Math.floor(leftSeconds));
  if (left >= DAY) {
    const days = Math.floor(left / DAY);
    return { over: false, far: true, text: days === 1 ? "1 dia" : `${days} dias` };
  }
  const hours = Math.floor(left / 3600);
  const rest = `${two(Math.floor((left % 3600) / 60))}:${two(left % 60)}`;
  return { over: left === 0, far: false, text: hours > 0 ? `${two(hours)}:${rest}` : rest };
}

/** "22/12/2027 às 23:59", always in Brasília time, so the server and the browser write the same. */
export function momentLabel(iso: string): string {
  const at = new Date(iso);
  const timeZone = "America/Sao_Paulo";
  return `${at.toLocaleDateString("pt-BR", { timeZone })} às ${at.toLocaleTimeString("pt-BR", { timeZone, hour: "2-digit", minute: "2-digit" })}`;
}
