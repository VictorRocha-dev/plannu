// A fake of Asaas itself (the REST v3 calls the API makes), so the real API drives every payment path in the tests: customers,
// subscriptions, their first charge, the Pix QR Code and the boleto line. Nothing is charged anywhere. A card ending in 0002 is
// refused; any other is approved at once. A Pix or a boleto stays PENDING until a test pays it through POST /__pay.
import { createServer } from "node:http";

// 1x1 PNG: the screen only has to show an image.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const saoPaulo = (date) => date.toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" });
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

export async function startFakeAsaas() {
  let n = 0;
  const id = (prefix) => `${prefix}_${(++n).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const customers = new Map();
  const subscriptions = new Map();
  const payments = new Map();
  let base = "";

  const send = (res, status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const readBody = (req) => new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => { try { resolve(JSON.parse(raw || "{}")); } catch { resolve({}); } });
  });
  const error = (res, status, code, description) => send(res, status, { errors: [{ code, description }] });

  const cardOf = (card) => {
    const number = String(card?.number ?? "").replace(/\D/g, "");
    return { creditCardNumber: number.slice(-4), creditCardBrand: number.startsWith("4") ? "VISA" : "MASTERCARD" };
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const path = url.pathname;
    const body = req.method === "GET" || req.method === "DELETE" ? {} : await readBody(req);
    let m;

    if (path === "/__reset") { customers.clear(); subscriptions.clear(); payments.clear(); return send(res, 200, { ok: true }); }
    if (path === "/__pay") {
      for (const p of payments.values()) if (p.status === "PENDING") Object.assign(p, { status: "RECEIVED", paymentDate: day() });
      return send(res, 200, { ok: true });
    }
    if (req.headers.access_token === undefined) return error(res, 401, "invalid_access_token", "A chave de API informada é inválida.");

    if (path === "/customers" && req.method === "GET") {
      const ref = url.searchParams.get("externalReference");
      return send(res, 200, { data: [...customers.values()].filter((c) => c.externalReference === ref) });
    }
    if (path === "/customers" && req.method === "POST") {
      const customer = { id: id("cus"), deleted: false, ...body };
      customers.set(customer.id, customer);
      return send(res, 200, customer);
    }
    if (path === "/subscriptions" && req.method === "GET") {
      const ref = url.searchParams.get("externalReference");
      return send(res, 200, { data: [...subscriptions.values()].filter((sub) => ref === null || sub.externalReference === ref) });
    }
    if (path === "/subscriptions" && req.method === "POST") {
      const card = body.creditCard;
      if (body.billingType === "CREDIT_CARD" && String(card?.number ?? "").replace(/\D/g, "").endsWith("0002")) {
        return error(res, 400, "invalid_creditCard", "Transação não autorizada. O cartão foi recusado pelo banco.");
      }
      const subscription = { id: id("sub"), customer: body.customer, cycle: body.cycle, status: "ACTIVE", deleted: false, billingType: body.billingType, value: body.value, externalReference: body.externalReference, ...(card ? { creditCard: cardOf(card) } : {}) };
      subscriptions.set(subscription.id, subscription);
      const payment = { id: id("pay"), subscription: subscription.id, customer: body.customer, dueDate: body.nextDueDate, value: body.value, billingType: body.billingType, description: body.description, deleted: false,
        status: body.billingType === "CREDIT_CARD" ? "CONFIRMED" : "PENDING", paymentDate: body.billingType === "CREDIT_CARD" ? day() : null,
        invoiceUrl: `${base}/i/${subscription.id}`, bankSlipUrl: body.billingType === "BOLETO" ? `${base}/boleto/${subscription.id}.pdf` : null };
      payments.set(payment.id, payment);
      return send(res, 200, subscription);
    }
    if ((m = /^\/subscriptions\/([\w-]+)$/.exec(path))) {
      const sub = subscriptions.get(m[1]);
      if (!sub) return error(res, 404, "invalid_action", "Assinatura não encontrada.");
      if (req.method === "GET") return send(res, 200, sub);
      if (req.method === "DELETE") { sub.deleted = true; sub.status = "INACTIVE"; return send(res, 200, { deleted: true, id: sub.id }); }
      if (req.method === "PUT") {
        Object.assign(sub, Object.fromEntries(Object.entries(body).filter(([k]) => ["value", "cycle", "billingType"].includes(k))));
        return send(res, 200, sub);
      }
    }
    if ((m = /^\/subscriptions\/([\w-]+)\/updateCreditCard$/.exec(path))) {
      const sub = subscriptions.get(m[1]);
      if (!sub) return error(res, 404, "invalid_action", "Assinatura não encontrada.");
      if (String(body.creditCard?.number ?? "").replace(/\D/g, "").endsWith("0002")) return error(res, 400, "invalid_creditCard", "Transação não autorizada.");
      sub.creditCard = cardOf(body.creditCard);
      sub.billingType = "CREDIT_CARD";
      return send(res, 200, sub);
    }
    if ((m = /^\/subscriptions\/([\w-]+)\/payments$/.exec(path))) return send(res, 200, { data: [...payments.values()].filter((p) => p.subscription === m[1]) });
    if (path === "/payments" && req.method === "GET") return send(res, 200, { data: [...payments.values()].filter((p) => p.customer === url.searchParams.get("customer")) });
    if ((m = /^\/payments\/([\w-]+)\/pixQrCode$/.exec(path))) {
      const p = payments.get(m[1]);
      return p ? send(res, 200, { encodedImage: PNG, payload: `00020126580014br.gov.bcb.pix0136${p.id}5204000053039865802BR`, expirationDate: saoPaulo(new Date(Date.now() + 30 * 60_000)) }) : error(res, 404, "invalid_action", "Cobrança não encontrada.");
    }
    if ((m = /^\/payments\/([\w-]+)\/identificationField$/.exec(path))) {
      return payments.has(m[1]) ? send(res, 200, { identificationField: "34191.09008 61207.727308 71444.640008 5 91330026000" }) : error(res, 404, "invalid_action", "Cobrança não encontrada.");
    }
    error(res, 404, "not_found", `Sem rota: ${req.method} ${path}`);
  });
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
  return { url: base, close: () => new Promise((r) => server.close(r)) };
}
