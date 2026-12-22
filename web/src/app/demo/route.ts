import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { safeCallbackUrl } from "@/server/auth-mode";
import { allow, clientAddress } from "@/server/rate-limit";
import { getControl } from "@/server/control/db";
import { demoEnabled, demoSessionCookie, ensureDemoUser, requestDemoToken } from "@/server/demo";

export const dynamic = "force-dynamic";

/** Where this app lives (AUTH_URL): behind a proxy `request.url` can be an internal address. */
const origin = (request: NextRequest) => new URL(process.env.AUTH_URL?.trim() || request.url).origin;

/**
 * "Ver a demonstração": opens the app on the example account, with no sign-up. Someone already signed in goes to the app as
 * they are (nobody is logged out by a link). The visit is a session cookie made here from a token of the demo client, short
 * lived, and per address limited so a loop cannot make Keycloak mint tokens all day.
 */
export async function GET(request: NextRequest) {
  // Where to land: the page a ran out visit was on (same-site paths only), else the home page.
  const home = new URL(safeCallbackUrl(request.nextUrl.searchParams.get("callbackUrl")), origin(request));
  if (!demoEnabled()) return NextResponse.redirect(home);

  const session = await auth();
  if (session?.user?.id && !session.error) return NextResponse.redirect(home);

  if (!allow("demo", [clientAddress(request.headers)])) return new NextResponse("Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente de novo.", { status: 429, headers: { "Retry-After": "60" } });

  try {
    const token = await requestDemoToken();
    await ensureDemoUser(await getControl());
    const secure = origin(request).startsWith("https://");
    const cookie = await demoSessionCookie(token, secure);
    const response = NextResponse.redirect(home);
    response.cookies.set(cookie.name, cookie.value, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: cookie.maxAge });
    return response;
  } catch (error) {
    console.error(error);
    return NextResponse.redirect(new URL("/login?error=Demo", origin(request)));
  }
}
