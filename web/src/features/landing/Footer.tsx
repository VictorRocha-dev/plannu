import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { brand } from "@/config/brand";
import { legalEntity } from "@/config/legal";
import { cx } from "@/lib/cx";
import { NAV, SOURCE_SOON } from "./content";
import { footerFacts } from "./footer-facts";
import { WRAP } from "./layout";
import { Perch } from "./yel/Perch";

const link = "rounded text-nav-muted underline-offset-4 transition-colors hover:text-nav-text hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const LICENCE_URL = "https://www.gnu.org/licenses/agpl-3.0.html";

function Column({ title, children }: { title: string; children: ReactNode }) {
  return (
    <nav aria-label={title}>
      <h2 className="text-[15px] font-semibold text-nav-text">{title}</h2>
      <ul className="mt-4 grid gap-3 text-[15px]">{children}</ul>
    </nav>
  );
}

/** Product, project and legal links, and the company that answers for the service. A value that is not set is not shown. */
export function Footer({ source }: { source: string | null }) {
  const facts = footerFacts(legalEntity());
  return (
    <footer data-navy="" className="relative bg-(--lp-navy) text-nav-text">
      <Perch id="footer" className="inset-x-6 bottom-full sm:inset-x-[6%]" size={76} start={0.82} hello="wave" wanders pace={90} />
      <div className={cx(WRAP, "grid gap-x-10 gap-y-12 pt-16 pb-14 sm:grid-cols-3 lg:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))]")}>
        <div className="sm:col-span-3 lg:col-span-1">
          <Logo height={56} />
          <p className="mt-5 max-w-[30ch] text-[15.5px] leading-[1.55] text-nav-muted">{brand.description}</p>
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
      <div className={WRAP}>
        <div className="flex flex-wrap justify-between gap-x-10 gap-y-4 border-t border-nav-border py-7 text-[14px] text-nav-muted">
          <p>{brand.maker}</p>
          {facts.length ? (
            <dl aria-label="Dados da empresa" className="flex flex-wrap gap-x-7 gap-y-2">
              {facts.map((fact) => (
                <div key={fact.label} className="flex flex-wrap gap-x-1.5">
                  <dt>{fact.label}:</dt>
                  <dd className="text-nav-text">
                    {fact.href ? (
                      <a href={fact.href} className={cx(link, "text-nav-text")}>
                        {fact.value}
                      </a>
                    ) : (
                      fact.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
