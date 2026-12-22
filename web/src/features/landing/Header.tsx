"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { PageLogo } from "@/components/brand/Logo";
import { MenuIcon, XIcon } from "@/components/icons";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { cx } from "@/lib/cx";
import { CodeButton, GithubIconLink, MainButton } from "./CodeButton";
import { NAV } from "./content";
import { WRAP } from "./layout";

const linkClass = "rounded-lg px-3 py-2 text-[14.5px] font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus";

/** Fixed and thin: it gets a background and a line once the page moves, and becomes a menu on small screens. */
export function Header({ source, startsOnNavy = false }: { source: string | null; /** The page opens on a navy section. */ startsOnNavy?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [onNavy, setOnNavy] = useState(startsOnNavy);
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 8);
      const sections = [...document.querySelectorAll("[data-navy]")].map((el) => el.getBoundingClientRect());
      setOnNavy(sections.some((box) => box.top <= 36 && box.bottom >= 36));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Escape closes the menu and gives the focus back to its button; so does a click outside.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <header
      data-scrolled={scrolled}
      className={cx(
        "fixed inset-x-0 top-0 z-50 border-b border-transparent text-ink transition-[background-color,border-color] duration-300",
        // Over a navy section it takes the dark tokens and the color of the section, whatever the theme.
        onNavy ? "dark bg-(--lp-tour)" : "data-[scrolled=true]:border-line data-[scrolled=true]:bg-page/97",
      )}
    >
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-10 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:text-ink focus:ring-2 focus:ring-focus">
        Pular para o conteúdo
      </a>
      <div className={cx(WRAP, "flex h-16 items-center justify-between gap-3 lg:h-[72px]")}>
        <div className="flex flex-1">
          <Link href="#topo" aria-label="Plannu, ir para o início da página" className="shrink-0 rounded-lg outline-offset-4 focus-visible:outline-2 focus-visible:outline-focus">
            <PageLogo height={48} className="max-lg:h-10 max-lg:w-auto" />
          </Link>
        </div>
        <nav aria-label="Principal" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className={linkClass}>
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex flex-1 items-center justify-end gap-1">
          <GithubIconLink url={source} place="header" className="max-lg:hidden" />
          <ThemeToggle />
          <Link href="/login" className={cx(linkClass, "text-ink max-lg:hidden")}>
            Entrar
          </Link>
          <MainButton size="sm" className="ml-2 max-lg:hidden" />
          <button ref={button} type="button" aria-expanded={open} aria-controls={menuId} aria-label={open ? "Fechar o menu" : "Abrir o menu"} onClick={() => setOpen((v) => !v)} className="grid size-10 place-items-center rounded-lg text-ink hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-focus lg:hidden">
            {open ? <XIcon aria-hidden="true" className="size-6" /> : <MenuIcon aria-hidden="true" className="size-6" />}
          </button>
        </div>
      </div>
      {open ? (
        <div ref={panel} id={menuId} className="mx-3 mt-1 rounded-2xl border border-line bg-surface p-3 shadow-popover lg:hidden">
          <nav aria-label="Menu" className="flex flex-col">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} onClick={() => setOpen(false)} className={cx(linkClass, "py-3 text-[16px]")}>
                {item.label}
              </a>
            ))}
            <Link href="/login" onClick={() => setOpen(false)} className={cx(linkClass, "py-3 text-[16px] text-ink")}>
              Entrar
            </Link>
          </nav>
          <div className="mt-2 flex flex-col gap-2 border-t border-line pt-3" onClick={() => setOpen(false)}>
            <MainButton className="w-full" />
            <CodeButton url={source} what="source" place="menu" variant="secondary" className="w-full" />
          </div>
        </div>
      ) : null}
    </header>
  );
}
