import { cookies } from "next/headers";
import { todayIso } from "@/domain/dates";
import { currentBilling } from "@/server/billing/runtime";
import { overviewOf } from "@/server/billing/service";
import { BANNER_COOKIE, bannerOf } from "./labels";
import { TrialBannerBar } from "./TrialBannerBar";

/**
 * Slim, dismissible banner for the app layout: "Seu teste termina em N dias · Assinar" during the trial and
 * "Assinatura vencida: modo somente leitura · Assinar" once read-only. Renders nothing without a signed-in user,
 * for a paying user, or after being closed today.
 */
export async function TrialBanner() {
  const now = new Date();
  let banner: ReturnType<typeof bannerOf> = null;
  try {
    const { store, userId } = await currentBilling();
    const overview = await overviewOf(store, userId, now);
    banner = overview ? bannerOf(overview) : null;
  } catch {
    // No session (login, public pages) or the control database is unreachable: the banner is never worth an error.
    return null;
  }
  if (!banner) return null;
  const dismissKey = `${banner.kind}-${todayIso(now)}`;
  if ((await cookies()).get(BANNER_COOKIE)?.value === dismissKey) return null;
  return <TrialBannerBar kind={banner.kind} text={banner.text} dismissKey={dismissKey} />;
}
