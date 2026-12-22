/** What the Pix screen says about the time left: a countdown for minutes, the day it ends when it lasts a day or more. */
export function countdownOf(leftSeconds: number, endsAtIso: string): { text: string; over: boolean; far: boolean } {
  const left = Math.max(0, Math.floor(leftSeconds));
  if (left >= 86400) return { over: false, far: true, text: new Date(endsAtIso).toLocaleDateString("pt-BR", { day: "2-digit", month: "long" }) };
  return { over: left === 0, far: false, text: `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}` };
}
