// A local OIDC issuer for the E2E harness, only node:crypto and node:http. It serves the discovery document and the JWKS of an
// RS256 key generated at start, and signs the tokens of one test user with the claims the API checks (iss, aud plannu-api, exp,
// sub; e-mail and name for the account that is provisioned on the first request). Nothing in the API is relaxed: the API is
// pointed here through AUTH_ISSUER_URI and validates signature, issuer, audience and expiry as it does against Keycloak.
import { createHash, createPrivateKey, createSign, generateKeyPairSync, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

export const TEST_USER = {
  sub: "3f0c1d2e-0000-4000-8000-00000000e2e1",
  email: "e2e@plannu.test",
  name: "E2E Tester",
};

/** The owner of the server: the same token as everyone else's plus the realm role the API checks for /admin (the claim `roles`). */
export const TEST_ADMIN = {
  sub: "3f0c1d2e-0000-4000-8000-00000000e2a1",
  email: "admin@plannu.test",
  name: "Admin E2E",
  roles: ["plannu-admin"],
};

/** Someone who signed up and never paid: it is not in PLANNU_BILLING_COMP_EMAILS, so the API gives it no access. */
export const TEST_UNPAID = {
  sub: "3f0c1d2e-0000-4000-8000-00000000e2b1",
  email: "unpaid@plannu.test",
  name: "Sem Assinatura E2E",
};

/** A person whose plan the tests turn into an ended one with SQL (see e2e/17-payments.spec.ts). */
export const TEST_EXPIRED = { sub: "3f0c1d2e-0000-4000-8000-00000000e2c2", email: "expired@plannu.test", name: "Plano Vencido" };

const USERS = { admin: TEST_ADMIN, unpaid: TEST_UNPAID, expired: TEST_EXPIRED };

/** A person made up for one test: `pay-abc` (never paid), `gr-abc` (to be released by the owner). Same e-mail and subject every time. */
const MADE_UP = /^(?:pay|gr|acc)-[a-z0-9]{1,16}$/;
const madeUp = (who) => ({ sub: `3f0c1d2e-0000-4000-8000-${createHash("sha1").update(who).digest("hex").slice(0, 12)}`, email: `${who}@plannu.test`, name: "Pessoa Teste" });

/** The client of the live demo (realm client `plannu-demo`): a service account, so its token has no e-mail and no name. */
export const DEMO_CLIENT = { id: "plannu-demo", secret: "e2e-demo-secret" };

const b64url = (input) => Buffer.from(input).toString("base64url");

/**
 * Starts the issuer. `port` 0 picks a free one. Routes (127.0.0.1 only):
 *   /.well-known/openid-configuration, /jwks.json : what the API reads to validate tokens
 *   POST /protocol/openid-connect/token            : the demo client's client_credentials grant (what Keycloak answers for plannu-demo);
 *                                                    a service account token with no e-mail, a new subject on every call
 *   /token?aud=&expires_in=&user=                  : a fresh signed token (defaults: plannu-api, 3600 s, the test user) as {access_token};
 *                                                    user=admin adds the plannu-admin role, user=unpaid is an account that never paid
 * The aud and expires_in parameters exist so a test can ask for a wrong-audience or expired token.
 */
export async function startTokenIssuer({ port = 0, path = "/realms/plannu-e2e", audience = "plannu-api" } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const kid = randomUUID();
  const jwk = { ...publicKey.export({ format: "jwk" }), kid, use: "sig", alg: "RS256" };
  const key = createPrivateKey(privateKey.export({ type: "pkcs8", format: "pem" }));
  let issuer = "";

  function sign({ aud = audience, expiresIn = 3600, user = TEST_USER, azp = "plannu-web" } = {}) {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: "RS256", typ: "JWT", kid };
    const payload = {
      iss: issuer,
      sub: user.sub,
      aud,
      azp,
      iat: now,
      exp: now + expiresIn,
      jti: randomUUID(),
      ...(user.email ? { email: user.email, email_verified: true, name: user.name, preferred_username: user.email } : {}),
      // Like Keycloak's mapper, only when the user has realm roles. The API reads nothing else to decide who is an admin.
      ...(user.roles ? { roles: user.roles } : {}),
    };
    const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(payload))}`;
    const signature = createSign("RSA-SHA256").update(input).sign(key).toString("base64url");
    return `${input}.${signature}`;
  }

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const send = (body) => {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(JSON.stringify(body));
    };
    if (url.pathname === `${path}/.well-known/openid-configuration`) {
      return send({
        issuer,
        jwks_uri: `${issuer}/jwks.json`,
        token_endpoint: `${issuer}/token`,
        authorization_endpoint: `${issuer}/auth`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
      });
    }
    if (url.pathname === `${path}/jwks.json`) return send({ keys: [jwk] });
    if (url.pathname === `${path}/protocol/openid-connect/token` && req.method === "POST") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const form = new URLSearchParams(body);
        const ok = form.get("grant_type") === "client_credentials" && form.get("client_id") === DEMO_CLIENT.id && form.get("client_secret") === DEMO_CLIENT.secret;
        if (!ok) {
          res.writeHead(401, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "unauthorized_client" }));
        }
        const user = { sub: randomUUID() };
        send({ access_token: sign({ expiresIn: 1800, user, azp: DEMO_CLIENT.id }), token_type: "Bearer", expires_in: 1800 });
      });
      return;
    }
    if (url.pathname === `${path}/token`) {
      const aud = url.searchParams.get("aud") ?? undefined;
      const expiresIn = url.searchParams.has("expires_in") ? Number(url.searchParams.get("expires_in")) : undefined;
      const wanted = url.searchParams.get("user") ?? "";
      const user = Object.hasOwn(USERS, wanted) ? USERS[wanted] : MADE_UP.test(wanted) ? madeUp(wanted) : undefined;
      return send({ access_token: sign({ aud, expiresIn, user }), token_type: "Bearer", expires_in: expiresIn ?? 3600 });
    }
    res.writeHead(404).end();
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", resolve);
  });
  issuer = `http://127.0.0.1:${server.address().port}${path}`;
  return { issuer, tokenUrl: `${issuer}/token`, sign, close: () => new Promise((resolve) => server.close(resolve)) };
}

// Standalone: node e2e/token-issuer.mjs [port]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const issuer = await startTokenIssuer({ port: Number(process.argv[2] ?? 0) });
  console.log(`issuer ${issuer.issuer}\ntoken  ${issuer.tokenUrl}`);
}
