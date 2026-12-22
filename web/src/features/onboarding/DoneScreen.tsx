"use client";

import Link from "next/link";
import { ChevronRightIcon, PiggyBankIcon, PlusIcon, ShapesIcon, type IconType } from "@/components/icons";
import { useComposer } from "@/components/finance/Composer";
import css from "@/components/wizard/wizard.module.css";
import { plural } from "@/lib/text";
import { cx } from "@/lib/cx";

type Counts = { accounts: number; cards: number; categories: number; tags: number };

function summary({ accounts, cards, categories, tags }: Counts): string | null {
  const parts = [
    accounts && plural(accounts, "conta", "contas"),
    cards && plural(cards, "cartão", "cartões"),
    categories && plural(categories, "categoria", "categorias"),
    tags && plural(tags, "tag", "tags"),
  ].filter(Boolean);
  if (!parts.length) return null;
  return `Você deixou pronto: ${parts.join(", ").replace(/, ([^,]*)$/, " e $1")}.`;
}

const row = "group flex w-full items-center gap-4 py-4 text-left transition-colors hover:bg-surface-muted/60 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus";

function Next({ icon: Icon, title, text, className, ...action }: { icon: IconType; title: string; text: string; className?: string } & ({ href: string; onClick?: never } | { onClick: () => void; href?: never })) {
  const body = (
    <>
      <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
        <Icon variant="bold" className="size-[22px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] leading-6 font-semibold text-ink">{title}</span>
        <span className="block text-[14px] leading-5 text-ink-muted">{text}</span>
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
    </>
  );
  return action.href ? (
    <Link href={action.href} className={cx(row, className)}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={action.onClick} className={cx(row, className)}>
      {body}
    </button>
  );
}

/** The warm last screen: what was set up and where to go next. */
export function DoneScreen({ counts }: { counts: Counts }) {
  const composer = useComposer();
  const line = summary(counts);
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">{line ?? "Tudo bem, você pode fazer isso quando quiser."} Quando quiser, é só continuar por aqui.</p>
      <ul className={cx(css.item, "divide-y divide-line rounded-2xl bg-surface-muted px-4 sm:px-5 [&_a]:-mx-4 [&_a]:px-4 sm:[&_a]:-mx-5 sm:[&_a]:px-5 [&_button]:-mx-4 [&_button]:px-4 sm:[&_button]:-mx-5 sm:[&_button]:px-5")}>
        <li>
          <Next icon={PlusIcon} title="Lançar o primeiro gasto" text="Registre uma despesa ou uma receita." onClick={() => composer.create("expense")} />
        </li>
        <li>
          <Next icon={ShapesIcon} title="Criar um orçamento" text="Defina quanto pode gastar em cada parte do mês." href="/orcamento" />
        </li>
        <li>
          <Next icon={PiggyBankIcon} title="Começar uma reserva" text="Guarde aos poucos para os imprevistos." href="/reserva" />
        </li>
      </ul>
    </>
  );
}
