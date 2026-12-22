import { todayIso, type IsoDate } from "@/domain/dates";
import { isQuoted, type AssetClass, type FixedTerms } from "@/domain/investments";
import { formatBRL } from "@/domain/money";
import { formatPercent } from "@/lib/format";
import type { Holding, Portfolio } from "@/server/api/investments";

// What the investments page says about money, prices and dates. Pure functions.

/** "+ R$ 12,00", "- R$ 3,50", "R$ 0,00". */
export const signedMoney = (cents: number) => (cents === 0 ? formatBRL(0) : `${cents > 0 ? "+" : "-"} ${formatBRL(Math.abs(cents))}`);

/** "+3,25%", "-1,5%", "0%". */
export const signedPercent = (share: number) => `${share > 0 ? "+" : share < 0 ? "-" : ""}${formatPercent(Math.abs(share))}`;

/** Result over what was put in; null when nothing was. */
export const resultShare = (result: number, cost: number) => (cost > 0 ? result / cost : null);

/** "15/03" in the current year, "15/03/2024" before it. */
export function dayText(date: IsoDate, today: IsoDate) {
  const day = `${date.slice(8, 10)}/${date.slice(5, 7)}`;
  return date.slice(0, 4) === today.slice(0, 4) ? day : `${day}/${date.slice(0, 4)}`;
}

const PRICE = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SMALL_PRICE = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumSignificantDigits: 4 });

/** Price of one share or coin, in reais: "R$ 32,10"; coins worth less than a cent keep their digits. */
export const formatPrice = (reais: number) => `R$ ${(reais > 0 && reais < 0.01 ? SMALL_PRICE : PRICE).format(reais)}`;

const QUANTITY = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 8 });
export const formatQuantity = (n: number) => QUANTITY.format(n);

/** "110% do CDI", "IPCA + 6% ao ano". */
export function yieldText(terms: FixedTerms): string {
  switch (terms.index) {
    case "cdi":
      return `${formatPercent(terms.rate)} do CDI`;
    case "selic":
      return `${formatPercent(terms.rate)} da Selic`;
    case "prefixed":
      return `${formatPercent(terms.rate)} ao ano`;
    case "ipca":
      return `IPCA + ${formatPercent(terms.rate)} ao ano`;
    case "savings":
      return "Rende como a poupança";
  }
}

/** Selling shares, taking money out of the rest. */
export const sellVerb = (assetClass: AssetClass) => (isQuoted(assetClass) ? "Vender" : "Resgatar");

/** Line under the value: what is held times today's price (what the value is made of), or how it yields. */
export function holdingDetail(h: Holding): string {
  if (isQuoted(h.class)) {
    const count = quantityText(h.class, h.quantity, h.symbol);
    const price = h.price ?? h.average_price;
    return price === null ? count : `${count} × ${formatPrice(price)}`;
  }
  if (h.terms) return yieldText(h.terms);
  return "Valor que você informa";
}

/** What is worth knowing about the value shown: an old price, no price, a value typed by hand, or the end of a term. Null when nothing. */
export function valueNote(h: Holding, today: IsoDate): string | null {
  if (h.terms?.maturity && h.terms.maturity <= today) return `Venceu em ${dayText(h.terms.maturity, today)}`;
  if (h.price_state === "none") return "Sem preço agora, mostrando o que você investiu";
  if (h.price_state === "old" && h.price_at) return `Preço de ${dayText(todayIso(new Date(h.price_at)), today)}`;
  if (h.class === "fund" && h.valued_on) return `Valor de ${dayText(h.valued_on, today)}`;
  return null;
}

/** Words for the change of the day: "Hoje" only when some price is from today. */
export function dayLabel(portfolio: Pick<Portfolio, "holdings">, today: IsoDate) {
  const fresh = portfolio.holdings.some((h) => !h.closed && h.day_cents !== null && h.price_at && todayIso(new Date(h.price_at)) === today);
  return fresh ? "Hoje" : "No último pregão";
}

/** Holdings in the order of the page, by class, each class by its value. */
export function groupHoldings(holdings: Holding[], order: AssetClass[]) {
  return order
    .map((assetClass) => {
      const items = holdings.filter((h) => h.class === assetClass);
      return { class: assetClass, items, value_cents: items.reduce((sum, h) => sum + h.value_cents, 0) };
    })
    .filter((g) => g.items.length > 0)
    .sort((a, b) => b.value_cents - a.value_cents);
}

/**
 * What a quantity field keeps of the typing: digits and, when fractions are allowed, one comma with up to `decimals` after it.
 * Without a comma, the last point is taken as one ("0.005" pasted from an exchange); with a comma, points are thousands.
 */
export function cleanQuantity(text: string, decimals: number): string {
  if (!decimals) return text.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const normalized = text.includes(",") ? text.replace(/\./g, "") : text.replace(/\.(?=[^.]*$)/, ",").replace(/\./g, "");
  const [whole, ...rest] = normalized.replace(/[^\d,]/g, "").split(",");
  const digits = whole.replace(/^0+(?=\d)/, "");
  return rest.length ? `${digits || "0"},${rest.join("").slice(0, decimals)}` : digits;
}

/** The number in a cleaned quantity; null when empty. */
export const readQuantity = (text: string) => (text && text !== "0," ? Number(text.replace(",", ".")) : null);

/** A quantity as the field shows it. */
export const quantityInput = (n: number | null) => (n === null ? "" : String(n).replace(".", ","));

/** What hidden money looks like. */
const HIDDEN_MONEY = "R$ •••••";

/** Money, or the dots when the eye is closed. */
export const maskedMoney = (cents: number, hidden: boolean) => (hidden ? HIDDEN_MONEY : formatBRL(cents));

/** Signed money, or the dots when the eye is closed. */
export const maskedSigned = (cents: number, hidden: boolean) => (hidden ? HIDDEN_MONEY : signedMoney(cents));

/** "8 ações", "1 cota", "0,0052 BTC": how much of a quoted one is held. Coins go by their code. */
export function quantityText(assetClass: AssetClass, quantity: number, symbol: string | null): string {
  if (assetClass === "crypto") return `${formatQuantity(quantity)} ${symbol ?? ""}`.trim();
  const unit = UNITS[assetClass];
  return unit ? `${formatQuantity(quantity)} ${quantity === 1 ? unit[0] : unit[1]}` : formatQuantity(quantity);
}

const UNITS: Partial<Record<AssetClass, [string, string]>> = { stock: ["ação", "ações"], fii: ["cota", "cotas"], etf: ["cota", "cotas"], bdr: ["BDR", "BDRs"] };

/** Change of a price as a fraction, with its sign: "+1,25%". Two decimals, as the market shows it. */
/** "+2,35%", "-0,40%"; a change that rounds to zero has no sign ("0,00%", never "-0,00%"). */
export const changeText = (ratio: number) => {
  if (!Number.isFinite(ratio)) return "—";
  const shown = CHANGE.format(Math.abs(ratio) * 100);
  const zero = Math.round(Math.abs(ratio) * 10000) === 0;
  return `${zero ? "" : ratio > 0 ? "+" : "-"}${shown}%`;
};
const CHANGE = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Tone of a change in Investimentos: green for gains (the owner chose it for this area only), the danger one for losses. */
export const changeTone = (value: number | null) => (value === null || value === 0 ? "text-ink-muted" : value > 0 ? "text-gain" : "text-danger");

const SP_DAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const SP_TIME = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

/** "14/12" in Brasília time. */
export const momentDay = (at: string | Date) => SP_DAY.format(new Date(at));
/** "18:04" in Brasília time. */
export const momentTime = (at: string | Date) => SP_TIME.format(new Date(at));

/** Coins may cost a fraction of a cent; papers of B3 go to the cent. */
export const priceDecimals = (assetClass: AssetClass) => (assetClass === "crypto" ? 8 : 2);

/** A price as the field shows it, with a comma and never in exponent notation. */
export const priceInput = (reais: number | null, decimals: number) => (reais === null ? "" : reais.toFixed(decimals).replace(/\.?0+$/, "").replace(".", ","));

/** Answer of an action whose request never came back: what the person reads instead of a crash. */
export const offline = () => ({ ok: false as const, error: "Não foi possível salvar. Confira a conexão e tente de novo." });

/** The name of a paper, unless the market list only knows its code (some BDRs come with the code as the name). */
export const realName = ({ name, symbol }: { name: string; symbol: string | null }) => (name && name.trim().toUpperCase() !== symbol?.toUpperCase() ? name : null);
