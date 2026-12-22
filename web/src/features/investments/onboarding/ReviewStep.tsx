import { BanknoteIcon, ShapesIcon, StarIcon, WalletIcon } from "@/components/icons";
import { SummaryList, type SummaryRow } from "@/components/wizard/SummaryList";
import { formatBRL } from "@/domain/money";
import { CLASS_INFO } from "../classes";
import { entryTitle } from "../entry";
import { activeEntries, entriesOf, stepsOf, targetName, totalOf, type Draft, type OnboardingStep, type Setup } from "./draft";

type Props = { draft: Draft; setup: Setup; created: number | null; /** Keys already saved by a try that stopped half way. */ saved: string[]; disabled: boolean; onEdit: (step: OnboardingStep) => void };

const list = (names: string[]) => (names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} e mais ${names.length - 3}`);

/** Everything that was chosen, each row one tap away from being changed. */
export function ReviewStep({ draft, setup, created, saved, disabled, onEdit }: Props) {
  const steps = stepsOf(draft, created);
  const entries = activeEntries(draft);
  const total = totalOf(entries);
  const name = targetName(draft, setup);
  const kinds = draft.watchOnly ? [] : draft.classes;
  const rows: SummaryRow[] = [
    {
      icon: WalletIcon,
      label: "Onde ficam",
      value: name,
      detail: draft.place === "new" ? "Conta nova, fora do Saldo Geral" : "Uma conta que você já usa",
      onEdit: steps.includes("place") ? () => onEdit("place") : undefined,
    },
    draft.watchOnly
      ? { icon: StarIcon, label: "O que você tem", value: "Só acompanhar por enquanto", detail: "Explore o mercado e siga favoritos.", onEdit: () => onEdit("classes") }
      : { icon: ShapesIcon, label: "Tipos", value: kinds.map((c) => CLASS_INFO[c].title).join(", "), onEdit: () => onEdit("classes") },
    ...kinds.map((c): SummaryRow => {
      const own = entriesOf(draft, c);
      return {
        icon: CLASS_INFO[c].icon,
        label: CLASS_INFO[c].title,
        value: own.length ? `${formatBRL(totalOf(own))}` : "Nenhum por enquanto",
        detail: own.length ? list(own.map((e) => `${entryTitle(e)}${saved.includes(e.key) ? " (salvo)" : ""}`)) : "Você adiciona quando quiser.",
        onEdit: () => onEdit(c),
      };
    }),
    ...(entries.length
      ? [
          {
            icon: BanknoteIcon,
            label: "Dinheiro",
            value: draft.place === "existing" ? "Já estava na conta" : "Investido antes do Plannu",
            detail: draft.place === "existing" ? "O saldo das contas não muda." : `${name || "A conta"} passa a mostrar ${formatBRL(total)}. As outras contas não mudam.`,
          },
        ]
      : []),
  ];
  return (
    <>
      {entries.length ? (
        <div className="num flex items-baseline justify-between gap-3 rounded-2xl bg-surface-muted px-4 py-3.5">
          <span className="text-[14.5px] text-ink-muted">{entries.length === 1 ? "1 investimento" : `${entries.length} investimentos`}</span>
          <span className="text-[20px] leading-7 font-semibold tracking-tight text-ink">{formatBRL(total)}</span>
        </div>
      ) : null}
      <SummaryList disabled={disabled} rows={rows} />
    </>
  );
}
