import type { AdminOrder, AdminSort } from "@/server/api/admin";

// The state of the "Pessoas" table lives in the URL: /admin?secao=pessoas&q=ana&ordenar=cadastro&sentido=desc&pagina=2.
// Names in the URL are Portuguese; the API's sort keys stay behind this file.

export const PAGE_SIZE = 20;

export type SortKey = "nome" | "email" | "plano" | "situacao" | "vencimento" | "cadastro" | "acesso" | "lancamentos" | "anexos";

export const SORTS: Record<SortKey, { api: AdminSort; label: string; /** The way a first click sorts: numbers and dates from the most. */ first: AdminOrder }> = {
  nome: { api: "name", label: "Nome", first: "asc" },
  email: { api: "email", label: "E-mail", first: "asc" },
  plano: { api: "plan", label: "Plano", first: "asc" },
  situacao: { api: "status", label: "Situação", first: "asc" },
  vencimento: { api: "endsAt", label: "Vencimento", first: "asc" },
  cadastro: { api: "createdAt", label: "Cadastro", first: "desc" },
  acesso: { api: "lastSeenAt", label: "Último acesso", first: "desc" },
  lancamentos: { api: "transactions", label: "Lançamentos", first: "desc" },
  anexos: { api: "attachmentBytes", label: "Anexos", first: "desc" },
};

export const SORT_KEYS = Object.keys(SORTS) as SortKey[];

export type PeopleQuery = { search: string; sort: SortKey; order: AdminOrder; page: number };

export const DEFAULT_QUERY: PeopleQuery = { search: "", sort: "cadastro", order: "desc", page: 1 };

type Raw = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** What the URL asks for; anything made by hand that does not fit falls back to the default instead of failing. */
export function peopleQueryFrom(params: Raw): PeopleQuery {
  const sort = one(params.ordenar) as SortKey | undefined;
  const key = sort && sort in SORTS ? sort : DEFAULT_QUERY.sort;
  const order = one(params.sentido);
  const page = Number(one(params.pagina));
  return {
    search: (one(params.q) ?? "").trim().slice(0, 100),
    sort: key,
    order: order === "asc" || order === "desc" ? order : sort && sort in SORTS ? SORTS[key].first : DEFAULT_QUERY.order,
    page: Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

/** The URL of a state of the table (the default values stay out of it). */
export function peopleHref(query: PeopleQuery): string {
  const params = new URLSearchParams({ secao: "pessoas" });
  if (query.search) params.set("q", query.search);
  if (query.sort !== DEFAULT_QUERY.sort || query.order !== DEFAULT_QUERY.order) {
    params.set("ordenar", query.sort);
    params.set("sentido", query.order);
  }
  if (query.page > 1) params.set("pagina", String(query.page));
  return `/admin?${params}`;
}

/** The link of a column header: the first click sorts it its natural way, the next ones turn it around. Back to page 1. */
export function sortedBy(query: PeopleQuery, key: SortKey): PeopleQuery {
  const order = query.sort === key ? (query.order === "asc" ? "desc" : "asc") : SORTS[key].first;
  return { ...query, sort: key, order, page: 1 };
}
