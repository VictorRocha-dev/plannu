import { cookies } from "next/headers";
import { todayIso } from "@/domain/dates";
import { readBilling } from "@/server/api/billing";
import { BANNER_COOKIE, bannerOf } from "./labels";
import { SubscriptionBannerBar } from "./SubscriptionBannerBar";

/**
 * Slim, dismissible banner for the app layout: "Assinatura vencida: modo somente leitura · Assinar" once a subscription
 * that ended leaves the account read-only. Renders nothing without a signed-in user, on a server that does not charge
 * (self-hosted), for an account that never paid (it has a page of its own), while the access is full, or after being
 * closed today.
 */
export async function SubscriptionBanner() {
  const now = new Date();
  let banner: ReturnType<typeof bannerOf> = null;
  try {
    const overview = await readBilling();
    banner = overview ? bannerOf(overview) : null;
  } catch {
    // No session (login, public pages) or the API is unreachable: the banner is never worth an error.
    return null;
  }
  if (!banner) return null;
  const dismissKey = `${banner.kind}-${todayIso(now)}`;
  if ((await cookies()).get(BANNER_COOKIE)?.value === dismissKey) return null;
  return <SubscriptionBannerBar text={banner.text} dismissKey={dismissKey} />;
}
