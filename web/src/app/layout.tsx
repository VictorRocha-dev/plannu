import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { Figtree } from "next/font/google";
import localFont from "next/font/local";
import { cookies, headers } from "next/headers";
import NextTopLoader from "nextjs-toploader";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import type { ShellFeatures } from "@/components/layout/Sidebar";
import { COOKIE_NOTICE, COOKIE_NOTICE_SEEN } from "@/components/layout/cookie-notice";
import { CookieNotice } from "@/components/layout/CookieNotice";
import { brand } from "@/config/brand";
import { themeInitScript } from "@/lib/theme";
import { openWithoutSubscription } from "@/features/billing/gate";
import { PlanInactiveGate } from "@/features/billing/PlanInactiveGate";
import { SubscriptionBanner } from "@/features/billing/SubscriptionBanner";
import { DemoBar } from "@/features/demo/DemoBar";
import { sourceUrl } from "@/config/public-links";
import { isDemoSession } from "@/server/demo-session";
import { ComposerProvider } from "@/components/finance/Composer";
import { RefsProvider, type Refs } from "@/components/finance/RefsContext";
import { isAdmin } from "@/server/admin-role";
import { authBypassed } from "@/server/auth-mode";
import { readBilling } from "@/server/api/billing";
import { lastPlaces, readBudget } from "@/server/api/budget";
import { listAccounts, listCards } from "@/server/api/accounts";
import { listCategories, listTags } from "@/server/api/catalog";
import { currentAccount, requireUser } from "@/server/session";
import "./globals.css";

// Figtree for everything (it has tabular figures, so columns of values line up); IBM Plex Mono, self-hosted (SIL OFL, see fonts/OFL-IBMPlexMono.txt), for code-like text.
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree", display: "swap" });
const plexMono = localFont({ src: "./fonts/IBMPlexMono-Regular.ttf", variable: "--font-plex-mono", weight: "400", display: "swap" });

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: brand.name, template: `%s · ${brand.name}` },
  applicationName: brand.name,
  description: brand.description,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: brand.themeColor, viewportFit: "cover" };

/** What the shell shows besides the app: the admin panel (only for the owner) and nothing but the subscription page for an account that never paid. */
const NO_FEATURES: ShellFeatures = { admin: false, focused: false, demo: false, inactive: false };

const EMPTY: Refs = { accounts: [], cards: [], categories: [], tags: [], budget: null, lastPlaces: {} };

/** The signed-in user and what every form needs. Nothing for a visitor (login, terms) or before "Criar conta". */
async function shellData() {
  const account = await requireUser()
    .then(() => currentAccount())
    .catch(() => null);
  if (!account) return { signedIn: false, user: null, refs: EMPTY, features: NO_FEATURES };
  // Without login (local use) the menu shows "Uso local" and no "Sair".
  const user = authBypassed() ? null : { name: account.name ?? account.email, email: account.email, image: account.image };
  // If the API cannot say, nothing is hidden and the panel stays out.
  const [overview, admin, demo] = await Promise.all([readBilling().catch(() => undefined), isAdmin(), isDemoSession()]);
  const features = { admin, focused: !demo && overview?.status === "none", demo, inactive: !demo && overview?.access === "read_only" };
  try {
    const [accounts, cards, categories, tags, budget, places] = await Promise.all([listAccounts(), listCards(), listCategories(), listTags(), readBudget(), lastPlaces()]);
    return { signedIn: true, user, refs: { accounts, cards, categories, tags, budget, lastPlaces: places }, features };
  } catch (err) {
    console.error(err);
    return { signedIn: true, user, refs: EMPTY, features };
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ signedIn, user, refs, features }, requestHeaders, jar] = await Promise.all([shellData(), headers(), cookies()]);
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  // An account that never paid sees only its subscription page (the API refuses its writes anyway). A client-side move
  // does not render this layout again, but with no menu there is nowhere to click to.
  if (features.focused && !openWithoutSubscription(requestHeaders.get("x-pathname") ?? "/")) redirect("/assinatura");
  return (
    <html lang="pt-BR" className={`${figtree.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <NextTopLoader color="var(--yv-accent)" height={3} showSpinner={false} shadow={false} zIndex={1600} nonce={nonce} />
        <PlanInactiveGate readOnly={Boolean(features.inactive)}>
        <RefsProvider value={refs}>
          <ComposerProvider>
            <AppShell user={user} signedIn={signedIn} features={features} banner={features.demo ? <DemoBar sourceHref={sourceUrl()} /> : <SubscriptionBanner />}>
              {children}
            </AppShell>
          </ComposerProvider>
        </RefsProvider>
        </PlanInactiveGate>
        {jar.get(COOKIE_NOTICE)?.value === COOKIE_NOTICE_SEEN ? null : <CookieNotice />}
      </body>
    </html>
  );
}
