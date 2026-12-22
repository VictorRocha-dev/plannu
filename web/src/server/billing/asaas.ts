import "server-only";

/**
 * Asaas REST v3 client (https://docs.asaas.com, "Autenticação", checked on 15/12/2026):
 * sandbox https://api-sandbox.asaas.com/v3, production https://api.asaas.com/v3, key in the `access_token` header,
 * and a User-Agent, required for accounts created after 13/06/2024.
 *
 * Only plain fetch. Every call has a timeout and fails with a typed AsaasError. Nothing here logs, and error texts coming
 * back from Asaas have any CPF/CNPJ-looking number masked, so a caller that logs an error never leaks the payer's document.
 */

export type AsaasEnv = "sandbox" | "production";

export const ASAAS_BASE_URLS: Record<AsaasEnv, string> = {
  sandbox: "https://api-sandbox.asaas.com/v3",
  production: "https://api.asaas.com/v3",
};

const DEFAULT_TIMEOUT_MS = 10_000;
const USER_AGENT = "Plannu/1.0";

// ---- Errors ----

export type AsaasErrorKind = "config" | "timeout" | "network" | "http" | "response";

/** Masks CPF (11 digits) and CNPJ (14 digits), formatted or not. */
export const maskDocuments = (text: string) =>
  text.replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}|\d{3}\.?\d{3}\.?\d{3}-?\d{2}/g, "***");

export class AsaasError extends Error {
  readonly kind: AsaasErrorKind;
  /** HTTP status, for `http` errors. */
  readonly status: number | null;
  /** Codes from Asaas' `errors[].code`. */
  readonly codes: string[];

  constructor(kind: AsaasErrorKind, message: string, options: { status?: number; codes?: string[] } = {}) {
    super(maskDocuments(message));
    this.name = "AsaasError";
    this.kind = kind;
    this.status = options.status ?? null;
    this.codes = options.codes ?? [];
  }
}

// ---- Shapes (only the fields the app reads) ----

export type AsaasCycle = "MONTHLY" | "YEARLY";
export type AsaasBillingType = "UNDEFINED" | "BOLETO" | "CREDIT_CARD" | "PIX" | "DEBIT_CARD" | "TRANSFER" | "DEPOSIT";
export type AsaasSubscriptionStatus = "ACTIVE" | "EXPIRED" | "INACTIVE";
export type AsaasPaymentStatus =
  | "PENDING"
  | "RECEIVED"
  | "CONFIRMED"
  | "OVERDUE"
  | "REFUNDED"
  | "RECEIVED_IN_CASH"
  | "REFUND_REQUESTED"
  | "REFUND_IN_PROGRESS"
  | "CHARGEBACK_REQUESTED"
  | "CHARGEBACK_DISPUTE"
  | "AWAITING_CHARGEBACK_REVERSAL"
  | "DUNNING_REQUESTED"
  | "DUNNING_RECEIVED"
  | "AWAITING_RISK_ANALYSIS";

export interface AsaasCustomer {
  id: string;
  name: string;
  email: string | null;
  externalReference: string | null;
  deleted: boolean;
}

export interface AsaasSubscription {
  id: string;
  customer: string;
  value: number;
  cycle: AsaasCycle;
  billingType: AsaasBillingType;
  nextDueDate: string;
  status: AsaasSubscriptionStatus;
  deleted: boolean;
  externalReference: string | null;
}

export interface AsaasPayment {
  id: string;
  customer: string;
  subscription: string | null;
  value: number;
  status: AsaasPaymentStatus;
  billingType: AsaasBillingType;
  dueDate: string;
  paymentDate: string | null;
  clientPaymentDate: string | null;
  description: string | null;
  invoiceUrl: string | null;
  transactionReceiptUrl: string | null;
  deleted: boolean;
}

interface AsaasList<T> {
  data: T[];
  hasMore: boolean;
  totalCount: number;
}

// ---- Inputs ----

export interface CustomerInput {
  name: string;
  email: string;
  /** Digits only. Sent to Asaas, never stored nor logged by the app. */
  cpfCnpj: string;
  /** The app's user id, so the customer can be found again. */
  externalReference: string;
}

export interface SubscriptionInput {
  customer: string;
  /** In reais, as Asaas expects (26.0, 238.8). */
  value: number;
  cycle: AsaasCycle;
  /** YYYY-MM-DD, the first charge. */
  nextDueDate: string;
  description: string;
  externalReference: string;
}

// ---- Client ----

export interface AsaasClientOptions {
  apiKey: string;
  env: AsaasEnv;
  /** Injected in tests; the global fetch otherwise. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

export type AsaasClient = ReturnType<typeof createAsaasClient>;

export function createAsaasClient({ apiKey, env, fetch: fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS }: AsaasClientOptions) {
  if (!apiKey) throw new AsaasError("config", "ASAAS_API_KEY não configurada.");
  const base = ASAAS_BASE_URLS[env];
  if (!base) throw new AsaasError("config", "ASAAS_ENV inválido (use sandbox ou production).");

  async function request<T>(method: "GET" | "POST" | "DELETE", path: string, body?: unknown): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${base}${path}`, {
        method,
        headers: {
          access_token: apiKey,
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
        cache: "no-store",
      });
    } catch (err) {
      if (controller.signal.aborted) throw new AsaasError("timeout", `Asaas não respondeu em ${timeoutMs} ms (${method} ${pathOnly(path)}).`);
      throw new AsaasError("network", `Falha de rede ao chamar o Asaas (${method} ${pathOnly(path)}): ${err instanceof Error ? err.message : "erro desconhecido"}.`);
    } finally {
      clearTimeout(timer);
    }

    const text = await response.text().catch(() => "");
    const json = parseJson(text);
    if (!response.ok) {
      const errors = readErrors(json);
      const detail = errors.map((e) => e.description).filter(Boolean).join(" ") || response.statusText || "sem detalhe";
      throw new AsaasError("http", `Asaas respondeu ${response.status} (${method} ${pathOnly(path)}): ${detail}`, {
        status: response.status,
        codes: errors.map((e) => e.code).filter((c): c is string => Boolean(c)),
      });
    }
    if (json === undefined) throw new AsaasError("response", `Resposta inválida do Asaas (${method} ${pathOnly(path)}).`);
    return json as T;
  }

  return {
    env,

    /** The customer whose externalReference is the user id, or a new one. */
    async findOrCreateCustomer(input: CustomerInput): Promise<AsaasCustomer> {
      const found = await request<AsaasList<AsaasCustomer>>("GET", `/customers?${query({ externalReference: input.externalReference, limit: 10 })}`);
      const existing = found.data.find((c) => !c.deleted);
      if (existing) return existing;
      return request<AsaasCustomer>("POST", "/customers", {
        name: input.name,
        email: input.email,
        cpfCnpj: input.cpfCnpj,
        externalReference: input.externalReference,
      });
    },

    /** billingType UNDEFINED: the customer picks Pix, boleto or card on the Asaas invoice page. */
    createSubscription(input: SubscriptionInput): Promise<AsaasSubscription> {
      return request<AsaasSubscription>("POST", "/subscriptions", { ...input, billingType: "UNDEFINED" });
    },

    getSubscription(id: string): Promise<AsaasSubscription> {
      return request<AsaasSubscription>("GET", `/subscriptions/${encodeURIComponent(id)}`);
    },

    /** Removes the subscription; Asaas also removes its pending charges. */
    cancelSubscription(id: string): Promise<{ deleted: boolean; id: string }> {
      return request("DELETE", `/subscriptions/${encodeURIComponent(id)}`);
    },

    async listSubscriptionPayments(id: string): Promise<AsaasPayment[]> {
      return (await request<AsaasList<AsaasPayment>>("GET", `/subscriptions/${encodeURIComponent(id)}/payments`)).data;
    },

    getPayment(id: string): Promise<AsaasPayment> {
      return request<AsaasPayment>("GET", `/payments/${encodeURIComponent(id)}`);
    },

    /** The customer's charges, newest first as Asaas lists them (one page). */
    async listCustomerPayments(customer: string, limit = 24): Promise<AsaasPayment[]> {
      return (await request<AsaasList<AsaasPayment>>("GET", `/payments?${query({ customer, limit })}`)).data;
    },
  };
}

/** The client of the environment: ASAAS_ENV (sandbox unless "production") and ASAAS_API_KEY. */
export function asaasFromEnv(options: Pick<AsaasClientOptions, "fetch" | "timeoutMs"> = {}): AsaasClient {
  const env: AsaasEnv = process.env.ASAAS_ENV === "production" ? "production" : "sandbox";
  return createAsaasClient({ apiKey: process.env.ASAAS_API_KEY ?? "", env, ...options });
}

/** Reais as Asaas reads them, from cents (2600 → 26, 23880 → 238.8). */
export const centsToValue = (cents: number) => Math.round(cents) / 100;

/** Cents from an Asaas value (238.8 → 23880). */
export const valueToCents = (value: number) => Math.round(value * 100);

// ---- Helpers ----

const query = (params: Record<string, string | number>) => new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString();

/** Error texts carry the path without its query string (it can hold a customer filter). */
const pathOnly = (path: string) => path.split("?")[0];

function parseJson(text: string): unknown {
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function readErrors(json: unknown): { code?: string; description?: string }[] {
  if (!json || typeof json !== "object" || !Array.isArray((json as { errors?: unknown }).errors)) return [];
  return ((json as { errors: unknown[] }).errors).filter((e): e is { code?: string; description?: string } => Boolean(e) && typeof e === "object");
}
