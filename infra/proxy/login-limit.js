// Limits how many login links can be asked for one e-mail address. It runs on the one request that makes Keycloak send the link:
// the POST of the e-mail form (login-actions/authenticate). The proxy is the only place that sees both the address and the
// caller before Keycloak writes to someone's mailbox; the link is sent by the magic link extension, which has no limit of its own.
//
// Fixed windows kept in an nginx shared dictionary (js_shared_dict_zone in nginx.conf): at most EMAIL_MAX requests per address
// in each WINDOW seconds, counted as soon as the request arrives (a refused one still counts, so retrying does not help).
// The address is normalized (trimmed, lower case) so Ana@X.com and " ana@x.com " are the same box. Nothing is stored but a hash.
import qs from "querystring";

const WINDOW = 600; // seconds
const EMAIL_MAX = 3; // links per address per window

function normalize(value) {
  return String(value || "").trim().toLowerCase();
}

// FNV-1a: only to avoid keeping the address itself in the dictionary, not a security hash.
function fingerprint(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h.toString(16);
}

function tooMany(r, retryAfter) {
  r.headersOut["Retry-After"] = String(retryAfter);
  r.headersOut["Content-Type"] = "text/html; charset=utf-8";
  r.return(429, "<!doctype html><meta charset=utf-8><title>Plannu</title><p style=\"font-family:sans-serif;max-width:32rem;margin:4rem auto\">" +
    "Foram pedidos links demais para este e-mail. Aguarde alguns minutos e tente de novo.</p>");
}

function badRequest(r) {
  r.headersOut["Content-Type"] = "text/plain; charset=utf-8";
  r.return(400, "Pedido inválido.");
}

function check(r) {
  let email = "";
  if (r.method === "POST") {
    // The browser form is always urlencoded. Anything else (multipart, JSON), a username in the query string or a field sent more
    // than once could be read differently by Keycloak than here (it uses the first value), so none of it goes through.
    const type = String(r.headersIn["Content-Type"] || "").toLowerCase();
    if (!type.startsWith("application/x-www-form-urlencoded") || r.args.username !== undefined) {
      badRequest(r);
      return;
    }
    const username = qs.parse(r.requestText || "").username;
    if (Array.isArray(username)) {
      badRequest(r);
      return;
    }
    email = normalize(username);
  }
  if (email) {
    const now = Math.floor(Date.now() / 1000);
    const slot = Math.floor(now / WINDOW);
    const used = ngx.shared.login.incr("e:" + fingerprint(email) + ":" + slot, 1, 0, WINDOW * 2);
    if (used > EMAIL_MAX) {
      tooMany(r, (slot + 1) * WINDOW - now);
      return;
    }
  }
  r.internalRedirect("@keycloak");
}

export default { check };
