import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import Link from "next/link";
import { PageLogo } from "@/components/brand/Logo";
import { ThemeToggle } from "@/components/layout/ThemeToggle";

/**
 * One layout for every docs page. The theme is the app's own (class on <html>, cookie shared with the login), not next-themes,
 * so Fumadocs' switch stays off and the sidebar footer carries the app's ThemeToggle. The logo goes back to the product's home.
 */
export const docsLayoutOptions: BaseLayoutProps = {
  nav: {
    title: (
      <span className="flex items-center gap-2.5">
        <PageLogo height={26} />
        <span className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[12px] font-semibold tracking-wide text-accent-text uppercase">Docs</span>
      </span>
    ),
    url: "/",
  },
  themeSwitch: { enabled: false },
};

/** Bottom of the sidebar (and of the phone menu): where to go next, and the theme. */
export const docsSidebarFooter = (
  <div className="flex items-center justify-between gap-2 text-[14px]">
    <nav aria-label="Plannu" className="flex items-center gap-4">
      <Link href="/precos" className="text-fd-muted-foreground transition-colors hover:text-fd-foreground">
        Preços
      </Link>
      <Link href="/" className="text-fd-muted-foreground transition-colors hover:text-fd-foreground">
        Ir para o Plannu
      </Link>
    </nav>
    <ThemeToggle />
  </div>
);
