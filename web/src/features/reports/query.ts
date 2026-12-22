import { monthOf, todayIso, type YearMonth } from "@/domain/dates";
import type { Granularity, ReportBasis } from "@/domain/reports";

// State of the Relatórios screen, kept in the URL. Values are the Portuguese words the links already used.

export type TabKey = "categorias" | "fluxo" | "compromissos" | "comparar" | "contas" | "tags";
export type BasisKey = "fatura" | "compra" | "parcela";
export type PeriodKey = "diario" | "semanal" | "mensal" | "acumulado";
type ViewKey = "rosca" | "linhas";
export type StatusKey = "pago" | "pendente";

export type ReportQuery = {
  month: YearMonth;
  tab: TabKey;
  basis: BasisKey;
  view: ViewKey;
  period: PeriodKey;
  /** Exact category ids; empty = all. */
  categories: number[];
  /** "a{id}" for accounts, "c{id}" for cards (as in Lançamentos); empty = all. */
  origins: string[];
  status: StatusKey | null;
  includeUnpaid: boolean;
  account: number | null;
  /** Comparar meses: the chosen months, or the average of the ones before `second`; null until chosen. */
  first: YearMonth | "media" | null;
  second: YearMonth | null;
  /** Comparar meses: counts both months to their last day, not only up to today's. */
  wholeMonth: boolean;
};

export type SearchParams = Record<string, string | string[] | undefined>;

export const BASIS: Record<BasisKey, ReportBasis> = { fatura: "invoice", compra: "purchase", parcela: "installment" };
export const GRANULARITY: Record<PeriodKey, Granularity> = { diario: "daily", semanal: "weekly", mensal: "monthly", acumulado: "cumulative" };

export const TAB_PERIODS: Record<TabKey, PeriodKey[]> = {
  categorias: ["diario", "semanal", "mensal"],
  fluxo: ["diario", "semanal", "mensal", "acumulado"],
  compromissos: ["diario"],
  comparar: ["diario"],
  contas: ["diario", "semanal", "mensal", "acumulado"],
  tags: ["diario"],
};
const defaultPeriod = (tab: TabKey): PeriodKey => (tab === "fluxo" ? "semanal" : "diario");

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T => allowed.find((a) => a === value) ?? fallback;
const idList = (value: string | undefined) => (value ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
const monthParam = (value: string | undefined): YearMonth | null => (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : null);
const thisMonth = () => monthOf(todayIso());

export function parseReportQuery(params: SearchParams, currentMonth = thisMonth()): ReportQuery {
  const get = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value : undefined;
  };
  const tab = pick<TabKey>(get("aba"), ["categorias", "fluxo", "compromissos", "comparar", "contas", "tags"], "categorias");
  const first = get("de") === "media" ? "media" : monthParam(get("de"));
  const second = monthParam(get("para"));
  return {
    month: monthParam(get("mes")) ?? currentMonth,
    tab,
    basis: pick<BasisKey>(get("base"), ["compra", "fatura", "parcela"], "compra"),
    view: pick<ViewKey>(get("visao"), ["rosca", "linhas"], "rosca"),
    period: pick(get("periodo"), TAB_PERIODS[tab], defaultPeriod(tab)),
    categories: idList(get("cat")),
    origins: (get("origem") ?? "").split(",").filter((o) => /^[ac]\d+$/.test(o)),
    status: get("status") === "pago" ? "pago" : get("status") === "pendente" ? "pendente" : null,
    includeUnpaid: get("naopagas") === "1",
    account: tab === "contas" ? (idList(get("conta"))[0] ?? null) : null,
    first,
    second: second === first ? null : second,
    wholeMonth: get("mesinteiro") === "1",
  };
}

/** Link to the screen with part of its state changed; defaults stay out of the URL. A tab change resets period and account. */
export function reportHref(query: ReportQuery, patch: Partial<ReportQuery>, currentMonth = thisMonth()): string {
  const tab = patch.tab ?? query.tab;
  const reset = tab === query.tab ? {} : { period: defaultPeriod(tab), account: null };
  const next: ReportQuery = { ...query, ...reset, ...patch };
  const entries: [string, string | false][] = [
    ["mes", next.month !== currentMonth && next.month],
    ["aba", next.tab !== "categorias" && next.tab],
    ["conta", next.account !== null && String(next.account)],
    ["base", next.basis !== "compra" && next.basis],
    ["visao", next.view !== "rosca" && next.view],
    ["periodo", next.period !== defaultPeriod(next.tab) && next.period],
    ["cat", next.categories.join(",")],
    ["origem", next.origins.join(",")],
    ["status", next.status ?? false],
    ["naopagas", next.includeUnpaid && "1"],
    ["de", next.first ?? false],
    ["para", next.second ?? false],
    ["mesinteiro", next.wholeMonth && "1"],
  ];
  const text = entries.filter(([, value]) => value).map(([key, value]) => `${key}=${value}`).join("&");
  return text ? `/relatorios?${text}` : "/relatorios";
}

export const activeFilters = (q: ReportQuery) => Number(q.categories.length > 0) + Number(q.origins.length > 0) + Number(q.status !== null);
