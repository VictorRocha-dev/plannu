// Proof of the API harness: starts Postgres + issuer + API (no web), creates an account and a transaction with the token,
// reads them back, and checks that a tampered token, a wrong audience, an expired token and no token all get 401.
// Run: node e2e/prove-api.mjs   (E2E_API_JAR points at the jar; default api/target)
import { spawn } from "node:child_process";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const stack = spawn(process.execPath, [resolve(import.meta.dirname, "serve-api.mjs")], {
  stdio: ["pipe", "pipe", "inherit"],
  env: { ...process.env, E2E_SKIP_WEB: "1", E2E_EXIT_ON_STDIN_CLOSE: "1" },
});
const exited = new Promise((r) => stack.on("exit", r));
const ready = await new Promise((res, rej) => {
  let buf = "";
  stack.stdout.on("data", (d) => {
    buf += d;
    const m = buf.match(/E2E_API_READY (.*)/);
    if (m) res(JSON.parse(m[1]));
  });
  exited.then((code) => rej(new Error(`harness exited early (${code})`)));
});

let failed = 0;
async function check(name, fn) {
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}: ${e.message}`);
  }
}

try {
  const token = async (query = "") => (await (await fetch(`${ready.tokenUrl}${query}`)).json()).access_token;
  const call = (path, { jwt, json } = {}) =>
    fetch(`${ready.apiUrl}${path}`, {
      method: json ? "POST" : "GET",
      headers: { ...(jwt ? { Authorization: `Bearer ${jwt}` } : {}), ...(json ? { "Content-Type": "application/json" } : {}) },
      body: json ? JSON.stringify(json) : undefined,
    });
  const good = await token();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

  let accountId;
  await check("creates an account with the token", async () => {
    const res = await call("/accounts", { jwt: good, json: { name: "Harness account", kind: "CHECKING", initialBalanceCents: 100000 } });
    assert.equal(res.status, 201);
    accountId = (await res.json()).id;
    assert.ok(accountId);
  });
  let txId;
  await check("creates a transaction with the token", async () => {
    const res = await call("/transactions", { jwt: good, json: { kind: "EXPENSE", description: "Harness coffee", amountCents: 1250, date: today, paid: true, accountId } });
    assert.equal(res.status, 201);
    txId = (await res.json())[0].id;
  });
  await check("reads the account back with the balance moved", async () => {
    const res = await call(`/accounts/${accountId}`, { jwt: good });
    assert.equal(res.status, 200);
    const account = await res.json();
    assert.equal(account.name, "Harness account");
    assert.equal(account.balanceCents, 100000 - 1250);
  });
  await check("reads the transaction back", async () => {
    const res = await call(`/transactions/${txId}`, { jwt: good });
    assert.equal(res.status, 200);
    assert.ok(JSON.stringify(await res.json()).includes("Harness coffee"));
  });

  const [h, p, s] = good.split(".");
  const payload = Buffer.from(p, "base64url");
  payload[payload.length - 3] ^= 1;
  const tampered = `${h}.${payload.toString("base64url")}.${s}`;
  await check("tampered token gets 401", async () => assert.equal((await call("/accounts", { jwt: tampered })).status, 401));
  await check("wrong audience gets 401", async () => { const r = await call("/accounts", { jwt: await token("?aud=other-api") }); assert.equal(r.status, 401, `got ${r.status} ${(await r.text()).slice(0, 200)}`); });
  await check("expired token gets 401", async () => assert.equal((await call("/accounts", { jwt: await token("?expires_in=-120") })).status, 401));
  await check("no token gets 401", async () => assert.equal((await call("/accounts")).status, 401));
} finally {
  stack.stdin.end();
  await exited;
}
console.log(failed ? `${failed} check(s) failed` : "all checks passed");
process.exit(failed ? 1 : 0);
