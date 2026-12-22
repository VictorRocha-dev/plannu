import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import localFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { brand } from "@/config/brand";
import { themeInitScript } from "@/lib/theme";
import { TrialBanner } from "@/features/billing/TrialBanner";
import { ComposerProvider } from "@/components/finance/Composer";
import { RefsProvider, type Refs } from "@/components/finance/RefsContext";
import { authBypassed } from "@/server/auth-mode";
import { lastPlaces, readBudget } from "@/server/budget";
import { getQ } from "@/server/db";
import { listAccounts, listCards, listCategories, listTags } from "@/server/repo";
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

const EMPTY: Refs = { accounts: [], cards: [], categories: [], tags: [], budget: null, lastPlaces: {} };

/** The signed-in user and what every form needs. Nothing for a visitor (login, terms) or before "Criar conta". */
async function shellData() {
  const account = await requireUser()
    .then(() => currentAccount())
    .catch(() => null);
  if (!account) return { signedIn: false, user: null, refs: EMPTY };
  // Without login (local use) the menu shows "Uso local" and no "Sair".
  const user = authBypassed() ? null : { name: account.name ?? account.email, email: account.email, image: account.image };
  try {
    const [accounts, cards, categories, tags, budget, places] = await Promise.all([listAccounts(), listCards(), listCategories(), listTags(), getQ().then(readBudget), getQ().then(lastPlaces)]);
    return { signedIn: true, user, refs: { accounts, cards, categories, tags, budget, lastPlaces: places } };
  } catch (err) {
    console.error(err);
    return { signedIn: true, user, refs: EMPTY };
  }
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [{ signedIn, user, refs }, nonce] = await Promise.all([shellData(), headers().then((h) => h.get("x-nonce") ?? undefined)]);
  return (
    <html lang="pt-BR" className={`${figtree.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <RefsProvider value={refs}>
          <ComposerProvider>
            <AppShell user={user} signedIn={signedIn} banner={<TrialBanner />}>
              {children}
            </AppShell>
          </ComposerProvider>
        </RefsProvider>
      </body>
    </html>
  );
}
