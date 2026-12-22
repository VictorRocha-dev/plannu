import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { brand } from "@/config/brand";
import { legalEntity } from "@/config/legal";
import { NAV, SOURCE_SOON } from "./content";
import { footerFacts } from "./footer-facts";
import { WRAP } from "./layout";
import { Perch } from "./yel/Perch";
import { YelvoSignature } from "./YelvoLogo";

const link = "rounded text-nav-text underline-offset-4 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
/** `brand.maker` without the name, which the logo says. */
const MADE_BY = brand.maker.replace(/ Yelvo$/, "");
/** The signature line of the brand manual. */
const MOTTO = "O futuro se constrói junto.";
const LICENCE_URL = "https://www.gnu.org/licenses/agpl-3.0.html";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-[13.5px] text-nav-muted">{title}</h2>
      <ul className="mt-3.5 grid gap-2.5 text-[15.5px] font-medium">{children}</ul>
    </nav>
  );
}

/** Plannu and its links, then who makes it, then the company that answers for the service. A value that is not set is not shown. */
export function Footer({ source }: { source: string | null }) {
  const facts = footerFacts(legalEntity());
  return (
    <footer data-navy="" className="relative bg-(--lp-navy) text-nav-text">
      <Perch id="footer" className="inset-x-6 bottom-full sm:inset-x-[6%]" size={76} start={0.82} hello="wave" wanders pace={90} />
      <div className={WRAP}>
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 pt-12 pb-11 sm:grid-cols-3 lg:grid-cols-[minmax(0,1fr)_repeat(3,auto)] lg:gap-x-20 xl:gap-x-28">
          <div className="col-span-full lg:col-span-1">
            <Logo height={60} />
            <p className="mt-4 max-w-[32ch] text-[16px] leading-[1.5] text-nav-muted">{brand.description}</p>
          </div>
          <Column title="Produto">
            {NAV.map((item) => (
              <li key={item.href}>
                <a href={item.href} className={link}>
                  {item.label}
                </a>
              </li>
            ))}
            <li>
              <Link href="/login" className={link}>
                Entrar
              </Link>
            </li>
          </Column>
          <Column title="Projeto">
            <li>
              {source ? (
                <a href={source} target="_blank" rel="noopener noreferrer" className={link}>
                  GitHub<span className="sr-only"> (abre em outra aba)</span>
                </a>
              ) : (
                <span className="text-nav-muted">{SOURCE_SOON}</span>
              )}
            </li>
            <li>
              <a href={LICENCE_URL} target="_blank" rel="noopener noreferrer" className={link}>
                Licença AGPL-3.0<span className="sr-only"> (abre em outra aba)</span>
              </a>
            </li>
          </Column>
          <Column title="Legal">
            <li>
              <Link href="/termos" className={link}>
                Termos de uso
              </Link>
            </li>
            <li>
              <Link href="/privacidade" className={link}>
                Política de privacidade
              </Link>
            </li>
          </Column>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-12 gap-y-6 border-t border-nav-border py-8">
          <p className="flex flex-wrap items-center gap-x-5 gap-y-3 text-[16px] text-nav-muted">
            {MADE_BY}
            <YelvoSignature width={176} />
          </p>
          <p className="text-[16px] text-nav-muted">{MOTTO}</p>
        </div>
        {facts.length ? (
          <dl aria-label="Dados da empresa" className="flex flex-wrap gap-x-7 gap-y-1.5 border-t border-nav-border py-5 text-[13px] leading-[1.5] text-nav-muted">
            {facts.map((fact) => (
              <div key={fact.label} className="flex flex-wrap gap-x-1.5">
                <dt>{fact.label}:</dt>
                <dd>{fact.href ? <a href={fact.href} className={link}>{fact.value}</a> : fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
    </footer>
  );
}
