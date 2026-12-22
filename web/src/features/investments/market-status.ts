import type { AssetClass } from "@/domain/investments";
import { formatPrice, momentDay, momentTime } from "./text";

// Whether the market is trading now, and the line under a price field. Pure functions; times in Brasília.

const WEEKDAY = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** B3 trades from 10:00 to 18:00 on weekdays (holidays are not known here). Coins never stop. */
export function isMarketOpen(assetClass: AssetClass, now: Date): boolean {
  if (assetClass === "crypto") return true;
  const parts = Object.fromEntries(WEEKDAY.formatToParts(now).map((p) => [p.type, p.value]));
  if (parts.weekday === "Sat" || parts.weekday === "Sun") return false;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return minutes >= 10 * 60 && minutes < 18 * 60;
}

export type QuoteLike = { price: number; at: string };

/** "Mercado fechado · último fechamento R$ 0,64 (14/12, 18:04)", or the price of now while it trades. */
export function quoteLine(assetClass: AssetClass, quote: QuoteLike, now: Date): string {
  const price = formatPrice(quote.price);
  if (assetClass === "crypto") return `Cripto negocia o dia todo · ${price} às ${momentTime(quote.at)}`;
  if (isMarketOpen(assetClass, now)) return `Mercado aberto · ${price} às ${momentTime(quote.at)}`;
  return `Mercado fechado · último fechamento ${price} (${momentDay(quote.at)}, ${momentTime(quote.at)})`;
}
