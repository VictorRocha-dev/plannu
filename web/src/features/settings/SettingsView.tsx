import { DEMO_APP, withBase } from "@/config/app-base";
import type { DataStats } from "@/server/api/stats";
import Link from "next/link";
import { CreditCardIcon, DatabaseIcon, DownloadIcon, LogOutIcon, UserIcon } from "@/components/icons";
import { panelClasses } from "@/components/layout/Page";
import { buttonClasses } from "@/components/ui/Button";
import { brDate } from "@/domain/dates";
import { signOutAction } from "@/server/auth-actions";
import type { StatementBatch } from "@/server/api/statement-imports";
import type { Preferences } from "@/server/api/preferences";
import { AppearanceSection } from "./AppearanceSection";
import { BudgetSection } from "./BudgetSection";
import { ImportsSection } from "./ImportsSection";
import { Section } from "./Section";
import { TransactionsSection } from "./TransactionsSection";

export type ProfileUser = { name: string; email: string; image: string | null };
export type { DataStats };

/** "Gerais", the last tab of Configurações: the signed-in user, the look, the list preferences, the budget and the data. */
export function SettingsView({ user, preferences, budgetCents, stats, imports, billing }: { user: ProfileUser | null; /** The server charges and this person pays: the Assinatura shortcut exists only then. */ billing: boolean; preferences: Preferences; budgetCents: number | null; stats: DataStats; imports: StatementBatch[] }) {
  return (
    <div className="space-y-5">
      <Profile user={user} billing={billing} />
      <div className="grid gap-5 lg:grid-cols-2">
        <AppearanceSection />
        <div className="flex min-w-0 flex-col gap-5">
          <TransactionsSection saved={preferences} />
          <BudgetSection totalCents={budgetCents} />
        </div>
      </div>
      <DataSection stats={stats} />
      <ImportsSection batches={imports} />
    </div>
  );
}

function Profile({ user, billing }: { user: ProfileUser | null; billing: boolean }) {
  const name = user?.name ?? "Uso local";
  return (
    <section className={panelClasses}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
        {user?.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
          <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-16 shrink-0 rounded-full object-cover" />
        ) : (
          <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-[24px] font-semibold text-on-accent">
            {name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[18px] leading-7 font-semibold tracking-tight text-ink">{name}</p>
          <p className="truncate text-[14.5px] text-ink-muted">{DEMO_APP ? "Dados de exemplo" : (user?.email ?? "Login desativado neste ambiente")}</p>
        </div>
        {/* The demo has no account to manage, no plan and nobody to sign out. */}
        {DEMO_APP ? null : (
          <div className="flex flex-wrap gap-2">
            <Link href="/conta" className={buttonClasses("secondary")}>
              <UserIcon aria-hidden="true" className="size-5" />
              Minha conta
            </Link>
            {billing ? (
              <Link href="/assinatura" className={buttonClasses("secondary")}>
                <CreditCardIcon aria-hidden="true" className="size-5" />
                Assinatura
              </Link>
            ) : null}
            {user ? (
              <form action={signOutAction}>
                <button type="submit" className={buttonClasses("secondary")}>
                  <LogOutIcon aria-hidden="true" className="size-5" />
                  Sair
                </button>
              </form>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}

function DataSection({ stats }: { stats: DataStats }) {
  const counts = [
    ["Lançamentos", stats.transactions],
    ["Contas", stats.accounts],
    ["Cartões", stats.cards],
    ["Categorias", stats.categories],
    ["Tags", stats.tags],
  ] as const;
  return (
    <Section title="Seus dados" description={stats.first ? `Seu histórico começa em ${brDate(stats.first)}` : "Nenhum lançamento ainda"} icon={DatabaseIcon}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {counts.map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-surface-muted px-5 py-4">
            <dt className="text-[14px] text-ink-muted">{label}</dt>
            <dd className="num mt-0.5 text-[22px] leading-8 font-semibold tracking-tight text-ink">{value.toLocaleString("pt-BR")}</dd>
          </div>
        ))}
      </dl>
      {DEMO_APP ? null : (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
          <div>
            <p className="text-[15px] font-medium text-ink">Exportar lançamentos</p>
            <p className="text-[14px] text-ink-muted">Planilha CSV com todo o histórico. Abre no Excel.</p>
          </div>
          <a href={withBase("/api/export")} className={buttonClasses("soft")}>
            <DownloadIcon aria-hidden="true" className="size-5" />
            Exportar CSV
          </a>
        </div>
      )}
    </Section>
  );
}
