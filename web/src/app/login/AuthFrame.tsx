import type { ReactNode } from "react";
import { Logo, Mascot } from "@/components/brand/Logo";
import { brand } from "@/config/brand";

// Full-screen frame for the screens outside the app shell (login, "Criar conta"): a brand panel on wide screens and a centered card,
// both following the light/dark theme.

export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh gap-4 bg-page text-ink lg:p-4">
      <aside className="relative hidden w-[44%] max-w-[620px] shrink-0 flex-col justify-between overflow-hidden rounded-3xl bg-nav p-12 text-nav-text lg:flex">
        <Logo height={64} className="self-start" />
        <div className="relative z-10 max-w-md">
          <p className="text-[14px] font-medium text-nav-muted">Finanças pessoais</p>
          <h1 className="mt-3 text-[40px] leading-[1.12] font-semibold tracking-tight">Cada real da sua vida, no lugar certo.</h1>
          <p className="mt-5 text-[16px] leading-relaxed text-nav-muted">{brand.description}</p>
        </div>
        <Mascot height={190} className="absolute right-10 bottom-10" />
        <p className="relative z-10 text-xs text-nav-muted">{brand.maker}</p>
      </aside>
      <main className="flex flex-1 items-center justify-center px-5 py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 rounded-lg bg-nav px-4 py-3 text-nav-text lg:hidden">
            <Logo height={50} />
          </div>
          <div className="rounded-3xl border border-line bg-surface p-7 sm:p-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
