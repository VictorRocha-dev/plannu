import Link from "next/link";
import { ChartPieIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { formatBRL } from "@/domain/money";
import { Section } from "./Section";

/** The monthly total of the budget, changed on its own screen. `totalCents` null = no budget yet. */
export function BudgetSection({ totalCents }: { totalCents: number | null }) {
  const created = totalCents !== null;
  return (
    <Section title="Orçamento" description="O plano para o dinheiro do mês" icon={ChartPieIcon}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        {created ? (
          <dl className="min-w-0">
            <dt className="text-[14px] text-ink-muted">Quanto você quer organizar por mês</dt>
            <dd className="num mt-0.5 text-[22px] leading-8 font-semibold tracking-tight text-ink">{formatBRL(totalCents)}</dd>
          </dl>
        ) : (
          <p className="text-[15px] text-ink-muted">Você ainda não tem um orçamento.</p>
        )}
        <Link href={created ? "/orcamento?editar=valor" : "/orcamento"} className={buttonClasses("soft")}>
          {created ? "Alterar" : "Criar orçamento"}
        </Link>
      </div>
    </Section>
  );
}
