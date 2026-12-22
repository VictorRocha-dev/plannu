// A small fake of the payment endpoints of the API (the shapes agreed in the payments contract), in front of the real API.
// It answers GET /billing, the payment calls and /admin/grants for a few named test users and passes everything else through,
// so the rest of the harness keeps testing the real API. Asaas is never called: a card ending in 0002 is refused, anything
// else is approved; a Pix or a boleto waits until a test pays it through POST /__fake/pay.
import { createServer, request as httpRequest } from "node:http";

const PLANS = [
  { id: "MONTHLY", label: "Mensal", months: 1, chargeCents: 1990, monthlyCents: 1990, savingsPercent: 0 },
  { id: "YEARLY", label: "Anual", months: 12, chargeCents: 19900, monthlyCents: 1658, savingsPercent: 17 },
];
// 1x1 transparent PNG: the screen only has to show an image.
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const FAKE_EMAILS = new Set(["payer@plannu.test", "expired@plannu.test", "granted@plannu.test"]);

const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function fresh(email) {
  const base = { enabled: true, status: "NONE", access: "READ_ONLY", courtesy: null, courtesyEndsOn: null, plan: null, method: null, card: null, periodEndsOn: null, nextCharge: null, nextPlan: null, hasCustomer: false, canCancel: false, awaitingPayment: false, plans: PLANS, pendingPayment: null };
  if (email === "expired@plannu.test") return { ...base, status: "EXPIRED", plan: "MONTHLY", method: "CREDIT_CARD", card: { brand: "VISA", last4: "4242" }, periodEndsOn: inDays(-3), hasCustomer: true };
  if (email === "granted@plannu.test") return { ...base, status: "COMP", access: "FULL", courtesy: "GRANTED" };
  return base;
}

export async function startBillingFake({ target }) {
  const states = new Map();
  let grants = [];
  const seen = new Set();
  const stateOf = (email) => {
    if (!states.has(email)) states.set(email, fresh(email));
    return states.get(email);
  };

  const emailOf = (req) => {
    const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
    try {
      return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).email ?? "";
    } catch {
      return "";
    }
  };
  const bodyOf = (req) => new Promise((res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => { try { res(JSON.parse(raw || "{}")); } catch { res({}); } });
  });
  const send = (res, status, body, type = "application/json") => {
    res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
    res.end(status === 204 ? undefined : JSON.stringify(body));
  };

  function pending(state, plan, method) {
    const cents = PLANS.find((p) => p.id === plan).chargeCents;
    const id = `pay_${Math.random().toString(36).slice(2, 8)}`;
    state.plan = plan;
    state.method = method;
    state.awaitingPayment = true;
    state.pendingPayment = {
      id, method, plan, cents, dueDate: method === "BOLETO" ? inDays(3) : today(), status: "WAITING",
      pix: method === "PIX" ? { qrCodePng: PNG, copyPaste: `00020126580014br.gov.bcb.pix0136${id}5204000053039865802BR`, expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() } : null,
      boleto: method === "BOLETO" ? { digitableLine: "34191.09008 61207.727308 71444.640008 5 91330026000", pdfUrl: "https://example.test/boleto.pdf" } : null,
    };
  }
  function activate(state, plan, method, card) {
    Object.assign(state, { status: "ACTIVE", access: "FULL", plan, method, card, awaitingPayment: false, pendingPayment: null, canCancel: true, hasCustomer: true, periodEndsOn: inDays(plan === "YEARLY" ? 365 : 30), nextCharge: { date: inDays(plan === "YEARLY" ? 365 : 30), cents: PLANS.find((p) => p.id === plan).chargeCents } });
  }

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    const email = emailOf(req);
    const path = url.pathname;

    if (path === "/__fake/reset") { states.clear(); grants = []; seen.clear(); return send(res, 200, { ok: true }); }
    if (path === "/__fake/pay" && req.method === "POST") {
      const state = stateOf(url.searchParams.get("email") ?? "");
      if (state.pendingPayment) activate(state, state.pendingPayment.plan, state.pendingPayment.method, null);
      return send(res, 200, { ok: true });
    }
    if (path === "/__fake/signed-in" && req.method === "POST") { seen.add((url.searchParams.get("email") ?? "").toLowerCase()); return send(res, 200, { ok: true }); }

    if (path === "/admin/grants") {
      // The role is checked by the real API for the rest of /admin; here only a token with the role may pass.
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
      let roles = [];
      try { roles = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).roles ?? []; } catch { /* no token */ }
      if (!roles.includes("plannu-admin")) return send(res, 403, { title: "Forbidden", status: 403 }, "application/problem+json");
      if (req.method === "GET") return send(res, 200, grants.map((g) => ({ ...g, inUse: seen.has(g.email) })));
      if (req.method === "POST") {
        const b = await bodyOf(req);
        const e = String(b.email ?? "").trim().toLowerCase();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) return send(res, 400, { title: "Bad Request", status: 400, detail: "Informe um e-mail válido." }, "application/problem+json");
        const grant = { id: crypto.randomUUID(), email: e, note: b.note ?? null, endsOn: b.endsOn ?? null, createdAt: new Date().toISOString(), createdBy: "admin@plannu.test", inUse: false, payingToo: e === "payer@plannu.test" && stateOf(e).status === "ACTIVE" };
        grants = [grant, ...grants.filter((g) => g.email !== e)];
        return send(res, 201, grant);
      }
    }
    const del = /^\/admin\/grants\/([\w-]+)$/.exec(path);
    if (del && req.method === "DELETE") { grants = grants.filter((g) => g.id !== del[1]); return send(res, 204, null); }

    if (FAKE_EMAILS.has(email) && path.startsWith("/billing")) {
      const state = stateOf(email);
      if (path === "/billing" && req.method === "GET") return send(res, 200, state);
      if (path === "/billing/payments") return send(res, 200, { available: true, payments: [] });
      const b = await bodyOf(req);
      if (path === "/billing/subscribe" || path === "/billing/payment-method") {
        if (path === "/billing/subscribe" && state.status === "ACTIVE") return send(res, 409, { title: "Conflict", status: 409, code: "already_subscribed", detail: "Você já tem uma assinatura ativa." }, "application/problem+json");
        const plan = b.plan ?? state.plan ?? "MONTHLY";
        if (b.method === "CREDIT_CARD") {
          const number = String(b.card?.number ?? "").replace(/\D/g, "");
          if (number.endsWith("0002")) return send(res, 422, { title: "Unprocessable Entity", status: 422, code: "card_refused", detail: "O cartão foi recusado pelo banco. Confira os dados ou tente outro cartão." }, "application/problem+json");
          activate(state, plan, "CREDIT_CARD", { brand: number.startsWith("4") ? "VISA" : "MASTERCARD", last4: number.slice(-4) });
        } else pending(state, plan, b.method);
        state.hasCustomer = true;
        return send(res, 200, state);
      }
      if (path === "/billing/plan") { state.nextPlan = b.plan; return send(res, 200, state); }
      if (path === "/billing/cancel") { state.canCancel = false; state.nextCharge = null; return send(res, 200, state); }
    }

    // Everything else goes to the real API.
    const upstream = httpRequest(new URL(path + url.search, target), { method: req.method, agent: false, headers: { ...req.headers, host: new URL(target).host, connection: "close" } }, (r) => {
      res.writeHead(r.statusCode ?? 502, r.headers);
      r.pipe(res);
    });
    upstream.on("error", () => send(res, 502, { title: "Bad Gateway" }));
    req.pipe(upstream);
  });
  // The web reuses its connections: do not close them from this side before it does (that shows up as ECONNRESET).
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", resolve); });
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((r) => server.close(r)) };
}
