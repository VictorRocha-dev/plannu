"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { COOKIE_NOTICE, COOKIE_NOTICE_SEEN } from "./cookie-notice";

// Pages made of a form that the notice would cover on a phone: there it sits at the very end of the page instead of floating.
const FORM_PAGES = /^\/(assinatura|criar-conta|login|onboarding)(\/|$)/;
const YEAR = 60 * 60 * 24 * 365;

/**
 * Tells which cookies exist. Plannu only sets necessary ones (login, theme, closed notices), so there is nothing to accept or
 * refuse. The day an analytics or ad cookie comes in, this must become a real choice, with nothing set before "Aceitar".
 */
export function CookieNotice() {
  const [open, setOpen] = useState(true);
  const inFlow = FORM_PAGES.test(usePathname());
  if (!open) return null;

  const close = () => {
    document.cookie = `${COOKIE_NOTICE}=${COOKIE_NOTICE_SEEN}; path=/; max-age=${YEAR}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    setOpen(false);
  };

  return (
    <section
      aria-label="Aviso de cookies"
      className={`z-40 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl border border-line bg-surface p-4 text-[14px] leading-relaxed text-ink-muted shadow-popover sm:fixed sm:right-6 sm:bottom-6 sm:left-auto sm:max-w-[440px] ${inFlow ? "relative mx-4 mt-2 mb-4" : "fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))]"}`}
    >
      <p className="min-w-[220px] flex-1">
        Usamos só cookies necessários, para o login e o tema.{" "}
        <Link href="/privacidade" className="font-semibold text-ink underline underline-offset-2">
          Saiba mais
        </Link>
      </p>
      <Button variant="primary" onClick={close}>
        Entendi
      </Button>
    </section>
  );
}
