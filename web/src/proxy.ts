import NextAuth, { type NextAuthRequest } from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { BASE_PATH, DEMO_APP } from "@/config/app-base";
import { siteUrl } from "@/config/public-links";
import { keycloakIssuer } from "@/server/auth-keycloak";
import { authBypassed } from "@/server/auth-mode";

/**
 * Every page and /api route needs a session: pages go to /login (and come back through callbackUrl), /api answers 401 JSON.
 * The data itself, and the terms and the deletion of the account, are checked where they are read (requireUser, with GET /me). Open: the home (it shows the welcome page to visitors), the login, Auth.js itself, the terms, the pricing page. Pages also get a Content-Security-Policy with a fresh nonce.
 */
const PUBLIC = [/^\/$/, /^\/login(\/start)?\/?$/, /^\/api\/auth(\/|$)/, /^\/termos\/?$/, /^\/privacidade\/?$/, /^\/precos\/?$/, /^\/docs(\/|$)/, /^\/sitemap\.xml$/, /^\/robots\.txt$/, /^\/manifest\.webmanifest$/];

const isApi = (pathname: string) => pathname === "/api" || pathname.startsWith("/api/");

/** Keycloak's origin: the sign-in and sign-out forms are server actions that redirect there. */
const keycloakOrigin = () => {
  try {
    return new URL(keycloakIssuer()).origin;
  } catch {
    return "";
  }
};

/** Scripts only with this request's nonce (Next adds it to its own); styles inline (components set style attributes). */
export function contentSecurityPolicy(nonce: string, dev = process.env.NODE_ENV === "development") {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Google profile photos; market logos come through /api/market/logo.
    "img-src 'self' data: blob: https://*.googleusercontent.com",
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    `form-action 'self' ${keycloakOrigin()}`.trim(),
    "frame-ancestors 'none'",
    // A copy on the person's own computer has no HTTPS to upgrade to (infra/local).
    ...(dev || process.env.AUTH_URL?.startsWith("http://") ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

/** Lets the request through; pages get the CSP, and the nonce in `x-nonce` for the theme script. */
function pass(request: NextRequest) {
  if (isApi(request.nextUrl.pathname)) return NextResponse.next();
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // The root layout cannot see the URL: it needs the path to keep an account that never paid on its subscription page.
  headers.set("x-pathname", request.nextUrl.pathname);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

// Reads the session only (no database): see auth.config.ts.
const { auth } = NextAuth(authConfig);

// Typed with the event so the middleware overload of `auth` is picked.
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- the parameter only selects the overload
const guarded = auth((req: NextAuthRequest, _event: NextFetchEvent) => {
  const { pathname, search } = req.nextUrl;
  const user = req.auth?.user;
  if (user?.id && !req.auth?.error) {
    // The terms and the deletion are the API's to say: the pages and actions read GET /me (server/session.ts).
    return pass(req);
  }
  if (isApi(pathname)) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const login = new URL("/login", req.nextUrl.origin);
  if (pathname !== "/") login.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(login);
});

/** Pages of the product that the demo links to: they open there. */
const PRODUCT_PAGES = /^\/(login|criar-conta|termos|privacidade|precos|docs)(\/|$)/;
/** What makes no sense with example data and nobody signed in: account, plan, connections, first-use guide, administration. */
const NOT_IN_DEMO = /^\/(conta|assinatura|open-finance|onboarding|admin)(\/|$)/;
const API_NOT_IN_DEMO = /^\/api\/(auth|admin|conta|export)(\/|$)/;

/** The demo has no session to check: everything it has is open, and the API refuses any change. */
function demoProxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (API_NOT_IN_DEMO.test(pathname)) return NextResponse.json({ error: "Não existe na demonstração." }, { status: 404 });
  if (PRODUCT_PAGES.test(pathname)) return NextResponse.redirect(`${siteUrl()}${pathname}`);
  if (NOT_IN_DEMO.test(pathname)) return NextResponse.redirect(`${siteUrl()}${BASE_PATH}`);
  return pass(request);
}

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (DEMO_APP) return demoProxy(request);
  if (authBypassed() || PUBLIC.some((p) => p.test(request.nextUrl.pathname))) return pass(request);
  return guarded(request, event);
}

export const config = {
  // "/" by itself: with a base path (the demo) the pattern below does not match the first page.
  // Static files (build output, brand assets, fonts, the icon) never need a session.
  matcher: ["/", "/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|md|woff2?|ttf)$).*)"],
};
