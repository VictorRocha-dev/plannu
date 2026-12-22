// Starts the whole stack of the E2E suite against the Spring API (not switched on yet; serve.mjs is still the active one):
//   throwaway Postgres (docker) -> local token issuer -> market server (fixed data) -> API (Flyway runs on the empty database) -> Next app.
// Every run begins with an empty database and stops only what it started. Ports are free ones unless E2E_*_PORT says otherwise.
//
// Environment (all optional):
//   E2E_API_JAR       path of the API jar (default: api/target/plannu-api-*.jar, the newest)
//   E2E_JAVA          java 25 executable (default: java on the PATH; the API is compiled for 25)
//   E2E_PORT          Next port (default 5176, the same as serve.mjs)
//   E2E_API_PORT, E2E_TOKEN_PORT, E2E_PG_PORT   fixed ports instead of free ones
//   E2E_SKIP_WEB=1    start only Postgres, issuer and API (the proof script uses it)
//   E2E_EXIT_ON_STDIN_CLOSE=1   shut everything down when stdin closes (a parent that cannot send signals, as on Windows)
// Prints one line `E2E_API_READY {json}` with the URLs when the API is healthy (and the Next app, unless skipped).
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { startFakeAsaas } from "./fake-asaas.mjs";
import { startMarketServer } from "./market-server.mjs";
import { startTokenIssuer } from "./token-issuer.mjs";

const root = resolve(import.meta.dirname, "..");
const repo = resolve(root, "..");
const LABEL = "plannu-e2e-harness";
const log = (message) => console.error(`[serve-api] ${message}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

async function freePort(wanted) {
  if (wanted) return Number(wanted);
  return new Promise((res, rej) => {
    const s = createServer();
    s.once("error", rej);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => res(port));
    });
  });
}

async function waitFor(what, probe, timeoutMs, isAlive = () => true) {
  const until = Date.now() + timeoutMs;
  let last;
  while (Date.now() < until) {
    if (!isAlive()) throw new Error(`${what}: the process exited before it was ready`);
    try {
      if (await probe()) return;
    } catch (error) {
      last = error;
    }
    await sleep(250);
  }
  throw new Error(`${what} not ready after ${timeoutMs / 1000}s${last ? `: ${last.message}` : ""}`);
}

function findJar() {
  if (process.env.E2E_API_JAR) return resolve(process.env.E2E_API_JAR);
  const dir = resolve(repo, "api/target");
  const jars = existsSync(dir) ? readdirSync(dir).filter((f) => /^plannu-api-.*\.jar$/.test(f) && !f.endsWith("-plain.jar")) : [];
  if (!jars.length) throw new Error("API jar not found: build it or set E2E_API_JAR");
  return resolve(dir, jars.sort((a, b) => statSync(resolve(dir, b)).mtimeMs - statSync(resolve(dir, a)).mtimeMs)[0]);
}

function killTree(child) {
  if (!child || child.exitCode !== null || !child.pid) return;
  try {
    if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else child.kill("SIGTERM");
  } catch {
    /* already gone */
  }
}

/** Containers of this harness left by a run that was killed without cleanup: only those labelled by us whose owner is dead. */
function sweepStale() {
  let lines = "";
  try {
    lines = docker("ps", "-a", "--filter", `label=${LABEL}`, "--format", '{{.ID}} {{.Label "owner"}}');
  } catch {
    return;
  }
  for (const line of lines.split("\n").filter(Boolean)) {
    const [id, owner] = line.split(" ");
    let alive = false;
    try {
      process.kill(Number(owner), 0);
      alive = true;
    } catch {
      /* dead */
    }
    if (!alive) {
      log(`removing stale container ${id}`);
      try {
        docker("rm", "-f", id);
      } catch {
        /* ignore */
      }
    }
  }
}

const started = { asaas: null, containerId: null, issuer: null, market: null, api: null, web: null, tmp: null };
let closing = false;

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  killTree(started.web);
  killTree(started.api);
  await started.asaas?.close().catch(() => {});
  await started.issuer?.close().catch(() => {});
  await started.market?.close().catch(() => {});
  if (started.containerId) {
    try {
      docker("rm", "-f", "-v", started.containerId);
    } catch {
      /* ignore */
    }
  }
  if (started.tmp) rmSync(started.tmp, { recursive: true, force: true });
  process.exit(code);
}

async function main() {
  const jar = findJar();
  started.tmp = mkdtempSync(resolve(tmpdir(), "plannu-e2e-"));
  sweepStale();

  // 1. Postgres: tmpfs data, so it is empty on every start and leaves nothing behind.
  const pgPort = await freePort(process.env.E2E_PG_PORT);
  const ownerPw = randomBytes(12).toString("hex");
  const appPw = randomBytes(12).toString("hex");
  const name = `plannu-e2e-pg-${process.pid}`;
  const t0 = Date.now();
  started.containerId = docker(
    "run", "-d", "--name", name, "--label", `${LABEL}=1`, "--label", `owner=${process.pid}`,
    "-e", "POSTGRES_USER=plannu", "-e", `POSTGRES_PASSWORD=${ownerPw}`, "-e", "POSTGRES_DB=plannu",
    "--tmpfs", "/var/lib/postgresql", "-p", `127.0.0.1:${pgPort}:5432`, "postgres:18-alpine",
  );
  // TCP check: while the image runs its init, the temporary server listens on the socket only.
  await waitFor("postgres", () => { docker("exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "plannu", "-d", "plannu"); return true; }, 60_000);
  // The same role as infra/postgres/init/02-app-role.sh (Flyway, run by the owner, grants it access).
  docker("exec", name, "psql", "-v", "ON_ERROR_STOP=1", "-U", "plannu", "-d", "plannu", "-c",
    `CREATE ROLE plannu_app LOGIN PASSWORD '${appPw}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;`);
  log(`postgres ready on ${pgPort} (${((Date.now() - t0) / 1000).toFixed(1)}s)`);

  // 2. Token issuer.
  started.issuer = await startTokenIssuer({ port: Number(process.env.E2E_TOKEN_PORT ?? 0) });
  // The market data: a local server with fixed data, in place of brapi, Yahoo and the Banco Central (the data of the API tests).
  started.market = await startMarketServer();
  started.asaas = await startFakeAsaas();

  // 3. API. Its cwd is a temp folder so no ../infra/.env is imported; the secrets above go in through the environment.
  const apiPort = await freePort(process.env.E2E_API_PORT);
  const apiUrl = `http://127.0.0.1:${apiPort}`;
  const jdbc = `jdbc:postgresql://127.0.0.1:${pgPort}/plannu`;
  started.api = spawn(process.env.E2E_JAVA || "java", ["-Duser.timezone=America/Sao_Paulo", "-jar", jar], {
    cwd: started.tmp,
    stdio: ["ignore", "inherit", "inherit"],
    env: {
      ...process.env,
      TZ: "America/Sao_Paulo",
      PORT: String(apiPort),
      DB_URL: jdbc, DB_USER: "plannu_app", DB_PASSWORD: appPw,
      DB_MIGRATION_USER: "plannu", DB_MIGRATION_PASSWORD: ownerPw,
      AUTH_ISSUER_URI: started.issuer.issuer,
      FILES_DIR: resolve(started.tmp, "files"),
      // The real HTTP provider, with its four base addresses on the local market server: nothing reaches brapi, Yahoo or the BCB.
      // The two test users that use the app are courtesy accounts, like the owner's friends: full access without paying. The
      // "unpaid" user is left out on purpose, to see what an account that never paid gets.
      PLANNU_BILLING_COMP_EMAILS: "e2e@plannu.test,admin@plannu.test",
      // Deleting an account needs the Keycloak admin client configured, or the API answers 503 and schedules nothing. Nothing here
      // calls Keycloak: the job that does it runs 7 days after the request. The owner's account (admin) and the demo cannot be deleted.
      PLANNU_KEYCLOAK_ADMIN_CLIENT_SECRET: "e2e-account-admin-secret",
      PLANNU_ACCOUNT_PROTECTED_EMAILS: "service-account-plannu-demo,admin@plannu.test",
      // Asaas itself is a fake (e2e/fake-asaas.mjs); everything else in billing is the real API.
      ASAAS_BASE_URL: started.asaas.url,
      ASAAS_API_KEY: "e2e-asaas-key",
      ASAAS_WEBHOOK_TOKEN: "e2e-webhook-token-0123456789-abcdefghij",
      // The live demo: the example account is written when the API starts (e2e/16-demo.spec.ts uses it).
      PLANNU_DEMO_ENABLED: "true",
      PLANNU_MARKET_PROVIDER: "http",
      PLANNU_MARKET_BRAPI_URL: started.market.url,
      PLANNU_MARKET_YAHOO_CHART_URL: started.market.url,
      PLANNU_MARKET_YAHOO_SEARCH_URL: started.market.url,
      PLANNU_MARKET_BCB_URL: started.market.url,
    },
  });
  started.api.on("exit", (code) => { if (!closing) { log(`API exited (${code})`); shutdown(1); } });
  await waitFor("api", async () => (await fetch(`${apiUrl}/actuator/health`)).ok, 120_000, () => started.api.exitCode === null);
  log(`api healthy on ${apiPort} (${((Date.now() - t0) / 1000).toFixed(1)}s since start)`);

  const ready = { apiUrl, asaasUrl: started.asaas.url, pg: name, issuer: started.issuer.issuer, tokenUrl: started.issuer.tokenUrl };

  // The local user comes without data, so the first-use guide would take every screen of the suite: its state starts as DONE (the
  // feature stays on; e2e/00-onboarding.spec.ts puts it back to PENDING for itself). The specs reach the API through harness.json.
  // The first-use guide is closed for the users that open the app itself (the ones whose plan the fake controls included).
  for (const who of [""]) {
    const { access_token: token } = await (await fetch(`${started.issuer.tokenUrl}${who}`)).json();
    const seeded = await fetch(`${apiUrl}/preferences/onboarding`, { method: "PUT", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ status: "DONE" }) });
    if (!seeded.ok) throw new Error(`could not seed the first-use guide: ${seeded.status}`);
  }
  mkdirSync(resolve(root, ".e2e"), { recursive: true });
  writeFileSync(resolve(root, ".e2e", `harness-${process.env.E2E_PORT ?? "5176"}.json`), JSON.stringify({ apiUrl, asaasUrl: started.asaas.url, pg: name, tokenUrl: started.issuer.tokenUrl }));

  // 4. Next app, with its own build folder: it reads API_URL and gets its token from E2E_TOKEN_URL.
  if (process.env.E2E_SKIP_WEB !== "1") {
    const webPort = process.env.E2E_PORT ?? "5176";
    const dir = resolve(root, ".e2e");
    mkdirSync(dir, { recursive: true });
    started.web = spawn(process.execPath, [resolve(root, "node_modules/next/dist/bin/next"), "dev", "-p", webPort], {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        AUTH_DISABLED: "true",
        // Not the address of whoever runs the suite (.env.local): the specs expect no public repository.
        NEXT_PUBLIC_SOURCE_URL: "",
        API_URL: apiUrl,
        E2E_TOKEN_URL: started.issuer.tokenUrl,
        NEXT_DIST_DIR: process.env.E2E_DIST_DIR ?? ".e2e/next-api",
        NEXT_TELEMETRY_DISABLED: "1",
        NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${resolve(root, "e2e/stub-market.cjs").replaceAll("\\", "/")}`.trim(),
      },
    });
    started.web.on("exit", (code) => { if (!closing) { log(`web exited (${code})`); shutdown(1); } });
    await waitFor("web", async () => (await fetch(`http://127.0.0.1:${webPort}/login`, { redirect: "manual" })).status < 500, 120_000, () => started.web.exitCode === null);
    ready.webUrl = `http://localhost:${webPort}`;
  }
  console.log(`E2E_API_READY ${JSON.stringify(ready)}`);
  log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}

for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"]) process.on(signal, () => shutdown(0));
if (process.env.E2E_EXIT_ON_STDIN_CLOSE === "1") {
  process.stdin.resume();
  process.stdin.on("end", () => shutdown(0));
  process.stdin.on("close", () => shutdown(0));
}
main().catch(async (error) => {
  log(`failed: ${error.message}`);
  await shutdown(1);
});
