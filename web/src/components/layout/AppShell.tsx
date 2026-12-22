"use client";

import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { readStorage, writeStorage } from "@/lib/storage";
import { Toaster } from "../ui/Toaster";
import { MobileBottomNav, MobileTopBar } from "./MobileNav";
import { Sidebar, type ShellFeatures, type ShellUser } from "./Sidebar";

const SIDEBAR_KEY = "yf-sidebar-collapsed";
const SIDEBAR_EVENT = "yf-sidebar-change";

const subscribe = (onChange: () => void) => {
  window.addEventListener(SIDEBAR_EVENT, onChange);
  return () => window.removeEventListener(SIDEBAR_EVENT, onChange);
};
const readCollapsed = () => readStorage(SIDEBAR_KEY) === "1";
const toggleCollapsed = () => {
  writeStorage(SIDEBAR_KEY, readCollapsed() ? "0" : "1");
  window.dispatchEvent(new Event(SIDEBAR_EVENT));
};

/** Pages with a frame of their own: the sign-in, the "Criar conta" step, the first-use guide, the terms, the prices, the result of a payment and the cancellation. */
const BARE = new Set(["/login", "/criar-conta", "/onboarding", "/termos", "/privacidade", "/precos", "/assinatura/sucesso", "/assinatura/cancelar"]);

/** The public documentation has its own frame. */
const isDocs = (pathname: string) => pathname === "/docs" || pathname.startsWith("/docs/");

/**
 * Side menu fixed to the left edge, full height, and the content scrolling beside it. Phones get a top bar and a bottom bar
 * instead. Visitors (not signed in) see the page alone.
 */
export function AppShell({ children, user, signedIn, features, banner }: { children: ReactNode; user: ShellUser | null; signedIn: boolean; features: ShellFeatures; /** Above the content (trial and subscription notice). */ banner?: ReactNode }) {
  const pathname = usePathname();
  const wide = useMediaQuery("(min-width: 1100px)", true);
  const userCollapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const collapsed = !wide || userCollapsed;

  if (!signedIn || features.focused || BARE.has(pathname) || isDocs(pathname)) return children;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-page print:block print:h-auto print:overflow-visible print:bg-transparent">
      <div className="contents print:hidden">
        <MobileTopBar />
      </div>
      <div className="flex min-h-0 flex-1 print:block">
        <div className="contents print:hidden">
          <Sidebar pathname={pathname} collapsed={collapsed} onToggleCollapsed={wide ? toggleCollapsed : undefined} user={user} features={features} />
        </div>
        <main id="content" className="yv-scroll min-w-0 flex-1 overflow-y-auto [scrollbar-gutter:stable] print:overflow-visible">
          {banner}
          {children}
        </main>
      </div>
      <div className="contents print:hidden">
        <MobileBottomNav pathname={pathname} user={user} features={features} />
        <Toaster />
      </div>
    </div>
  );
}
