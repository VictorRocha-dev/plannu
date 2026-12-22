import NextAuth, { type NextAuthRequest } from "next-auth";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { authConfig } from "@/auth.config";
import { keycloakIssuer } from "@/server/auth-keycloak";
import { authBypassed } from "@/server/auth-mode";

/**
 * Every page and /api route needs a session: pages go to /login (and come back through callbackUrl), /api answers 401 JSON.
 * A session whose user has not finished "Criar conta" only reaches that step. The data itself is checked again where it is
 * read (requireUser). Open: the home (it shows the welcome page to visitors), the login, Auth.js itself, the terms, the pricing page. Pages also get a Content-Security-Policy with a fresh nonce.
 */
const PUBLIC = [/^\/$/, /^\/login(\/start)?\/?$/, /^\/demo\/?$/, /^\/api\/auth(\/|$)/, /^\/termos\/?$/, /^\/privacidade\/?$/, /^\/precos\/?$/, /^\/sitemap\.xml$/, /^\/robots\.txt$/, /^\/manifest\.webmanifest$/];
const ONBOARDING = /^\/criar-conta\/?$/;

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
    ...(dev ? [] : ["upgrade-insecure-requests"]),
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
    if (user.termsAccepted || ONBOARDING.test(pathname)) return pass(req);
    if (isApi(pathname)) return NextResponse.json({ error: "Conclua a criação da conta." }, { status: 403 });
    const step = new URL("/criar-conta", req.nextUrl.origin);
    if (pathname !== "/") step.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(step);
  }
  if (isApi(pathname)) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  // A demo visit that ran out: a new one, not a login (the demo has no account to sign in to).
  if (req.auth?.demo) {
    const again = new URL("/demo", req.nextUrl.origin);
    if (pathname !== "/") again.searchParams.set("callbackUrl", `${pathname}${search}`);
    return NextResponse.redirect(again);
  }
  const login = new URL("/login", req.nextUrl.origin);
  if (pathname !== "/") login.searchParams.set("callbackUrl", `${pathname}${search}`);
  return NextResponse.redirect(login);
});

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (authBypassed() || PUBLIC.some((p) => p.test(request.nextUrl.pathname))) return pass(request);
  return guarded(request, event);
}

export const config = {
  // Static files (build output, brand assets, fonts, the icon) never need a session.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|woff2?|ttf)$).*)"],
};
