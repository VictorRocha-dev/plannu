import { afterEach, describe, expect, it, vi } from "vitest";
import { asaasFromEnv, AsaasError, createAsaasClient, maskDocuments } from "@/server/billing/asaas";
import { payment, subscription } from "./billing-fixtures";

type Call = { url: string; init: RequestInit };

/** A fetch that answers from a list of responses, in order, and records the requests. No network. */
function fakeFetch(...responses: (Response | Error | "hang")[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next === "hang") {
      return new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
    }
    if (next instanceof Error) throw next;
    return next;
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const list = (data: unknown[]) => json({ object: "list", hasMore: false, totalCount: data.length, limit: 10, offset: 0, data });
const client = (f: typeof fetch, env: "sandbox" | "production" = "sandbox", timeoutMs?: number) => createAsaasClient({ apiKey: "key_test", env, fetch: f, timeoutMs });

describe("Asaas client: requests", () => {
  it("uses the sandbox URL, the access_token header and a User-Agent", async () => {
    const f = fakeFetch(json(payment()));
    await client(f.fetch).getPayment("pay_1");
    expect(f.calls[0].url).toBe("https://api-sandbox.asaas.com/v3/payments/pay_1");
    const headers = f.calls[0].init.headers as Record<string, string>;
    expect(headers.access_token).toBe("key_test");
    expect(headers["User-Agent"]).toMatch(/^Plannu\//);
    expect(f.calls[0].init.method).toBe("GET");
    expect(f.calls[0].init.body).toBeUndefined();
  });

  it("uses the production URL", async () => {
    const f = fakeFetch(json(subscription()));
    await client(f.fetch, "production").getSubscription("sub_1");
    expect(f.calls[0].url).toBe("https://api.asaas.com/v3/subscriptions/sub_1");
  });

  it("reuses a customer found by externalReference", async () => {
    const f = fakeFetch(list([{ id: "cus_old", deleted: true }, { id: "cus_1", name: "Ana", deleted: false }]));
    const customer = await client(f.fetch).findOrCreateCustomer({ name: "Ana", email: "ana@example.com", cpfCnpj: "52998224725", externalReference: "u1" });
    expect(customer.id).toBe("cus_1");
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0].url).toBe("https://api-sandbox.asaas.com/v3/customers?externalReference=u1&limit=10");
  });

  it("creates the customer with name, e-mail, CPF and the user id", async () => {
    const f = fakeFetch(list([]), json({ id: "cus_new", deleted: false }));
    const customer = await client(f.fetch).findOrCreateCustomer({ name: "Ana", email: "ana@example.com", cpfCnpj: "52998224725", externalReference: "u1" });
    expect(customer.id).toBe("cus_new");
    expect(f.calls[1].url).toBe("https://api-sandbox.asaas.com/v3/customers");
    expect(f.calls[1].init.method).toBe("POST");
    expect((f.calls[1].init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(JSON.parse(String(f.calls[1].init.body))).toEqual({ name: "Ana", email: "ana@example.com", cpfCnpj: "52998224725", externalReference: "u1" });
  });

  it("creates a subscription with billingType UNDEFINED", async () => {
    const f = fakeFetch(json(subscription({ id: "sub_9", cycle: "YEARLY", value: 238.8 })));
    const sub = await client(f.fetch).createSubscription({ customer: "cus_1", value: 238.8, cycle: "YEARLY", nextDueDate: "2026-12-22", description: "Plannu anual", externalReference: "u1" });
    expect(sub.id).toBe("sub_9");
    expect(f.calls[0].url).toBe("https://api-sandbox.asaas.com/v3/subscriptions");
    expect(JSON.parse(String(f.calls[0].init.body))).toEqual({
      customer: "cus_1", value: 238.8, cycle: "YEARLY", nextDueDate: "2026-12-22", description: "Plannu anual", externalReference: "u1", billingType: "UNDEFINED",
    });
  });

  it("cancels with DELETE and lists payments", async () => {
    const f = fakeFetch(json({ deleted: true, id: "sub_1" }), list([payment()]), list([payment({ id: "pay_2" })]));
    const asaas = client(f.fetch);
    expect(await asaas.cancelSubscription("sub_1")).toEqual({ deleted: true, id: "sub_1" });
    expect(f.calls[0]).toMatchObject({ url: "https://api-sandbox.asaas.com/v3/subscriptions/sub_1", init: { method: "DELETE" } });
    expect((await asaas.listSubscriptionPayments("sub_1"))[0].id).toBe("pay_1");
    expect(f.calls[1].url).toBe("https://api-sandbox.asaas.com/v3/subscriptions/sub_1/payments");
    expect((await asaas.listCustomerPayments("cus_1"))[0].id).toBe("pay_2");
    expect(f.calls[2].url).toBe("https://api-sandbox.asaas.com/v3/payments?customer=cus_1&limit=24");
  });

  it("escapes ids in paths", async () => {
    const f = fakeFetch(json(payment()));
    await client(f.fetch).getPayment("pay/../x");
    expect(f.calls[0].url).toBe("https://api-sandbox.asaas.com/v3/payments/pay%2F..%2Fx");
  });
});

describe("Asaas client: errors", () => {
  it("turns an error answer into a typed http error with the codes", async () => {
    const f = fakeFetch(json({ errors: [{ code: "invalid_value", description: "O valor deve ser maior que 0." }] }, 400));
    const err = await client(f.fetch).getPayment("pay_1").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AsaasError);
    expect(err).toMatchObject({ kind: "http", status: 400, codes: ["invalid_value"] });
    expect((err as Error).message).toContain("O valor deve ser maior que 0.");
  });

  it("masks a CPF or CNPJ echoed by Asaas", async () => {
    const f = fakeFetch(json({ errors: [{ code: "invalid_cpfCnpj", description: "O CPF 529.982.247-25 é inválido (52998224725)." }] }, 400));
    const err = (await client(f.fetch).findOrCreateCustomer({ name: "A", email: "a@b.c", cpfCnpj: "52998224725", externalReference: "u" }).catch((e: unknown) => e)) as AsaasError;
    expect(err.message).not.toMatch(/529\.?982/);
    expect(maskDocuments("CNPJ 12.345.678/0001-95 e 12345678000195")).toBe("CNPJ *** e ***");
  });

  it("reports 401 without a body", async () => {
    const f = fakeFetch(new Response("", { status: 401, statusText: "Unauthorized" }));
    await expect(client(f.fetch).getPayment("pay_1")).rejects.toMatchObject({ kind: "http", status: 401, codes: [] });
  });

  it("times out", async () => {
    const f = fakeFetch("hang");
    const err = await client(f.fetch, "sandbox", 20).getPayment("pay_1").catch((e: unknown) => e);
    expect(err).toMatchObject({ kind: "timeout" });
    expect((err as Error).message).toContain("20 ms");
  });

  it("reports network failures", async () => {
    const f = fakeFetch(new TypeError("fetch failed"));
    await expect(client(f.fetch).getPayment("pay_1")).rejects.toMatchObject({ kind: "network" });
  });

  it("reports a 200 that is not JSON", async () => {
    const f = fakeFetch(new Response("<html>", { status: 200 }));
    await expect(client(f.fetch).getPayment("pay_1")).rejects.toMatchObject({ kind: "response" });
  });

  it("keeps the query string (customer filter) out of error messages", async () => {
    const f = fakeFetch(json({ errors: [] }, 500));
    const err = (await client(f.fetch).listCustomerPayments("cus_secret").catch((e: unknown) => e)) as AsaasError;
    expect(err.message).toContain("GET /payments");
    expect(err.message).not.toContain("cus_secret");
  });
});

describe("Asaas client: configuration", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("needs an API key", () => {
    expect(() => createAsaasClient({ apiKey: "", env: "sandbox" })).toThrow(AsaasError);
  });

  it("reads ASAAS_ENV and ASAAS_API_KEY, sandbox by default", async () => {
    vi.stubEnv("ASAAS_API_KEY", "key_env");
    vi.stubEnv("ASAAS_ENV", "");
    const f = fakeFetch(json(payment()), json(payment()));
    expect(asaasFromEnv({ fetch: f.fetch }).env).toBe("sandbox");
    vi.stubEnv("ASAAS_ENV", "production");
    const prod = asaasFromEnv({ fetch: f.fetch });
    await prod.getPayment("pay_1");
    expect(prod.env).toBe("production");
    expect(f.calls[0].url.startsWith("https://api.asaas.com/v3/")).toBe(true);
    expect((f.calls[0].init.headers as Record<string, string>).access_token).toBe("key_env");
  });
});
