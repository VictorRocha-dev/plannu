import type { NextRequest } from "next/server";
import { safeCallbackUrl } from "@/server/auth-mode";
import { startKeycloakSignIn } from "@/server/keycloak-session";

/** /login lands here: a Route Handler can set the cookies Auth.js needs (PKCE, state) before sending the browser to Keycloak. */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return startKeycloakSignIn(safeCallbackUrl(params.get("callbackUrl")), params.get("idp"));
}
