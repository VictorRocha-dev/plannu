import { FREE_NAME } from "@/components/finance/PartMark";
import { BanknoteIcon, ShapesIcon, WalletIcon, type IconType } from "@/components/icons";
import { SummaryList } from "@/components/wizard/SummaryList";
import { shortMoney } from "../../reserve/status";
import { activeParts, freeOf, partsTotal, type BudgetStep, type Draft } from "./draft";

type Row = { icon: IconType; label: string; value: string; detail?: string; step: BudgetStep };

const summary = (draft: Draft): Row[] => [
  { icon: BanknoteIcon, label: "Valor do mês", value: shortMoney(draft.total ?? 0), step: "total" },
  { icon: ShapesIcon, label: "Partes", value: activeParts(draft).map((p) => p.name.trim()).join(", "), step: "parts" },
  { icon: WalletIcon, label: "Valores", value: `${shortMoney(partsTotal(draft))} nas partes`, detail: `${shortMoney(freeOf(draft))} em ${FREE_NAME}`, step: "amounts" },
];

type Props = { draft: Draft; disabled: boolean; onEdit: (step: BudgetStep) => void };

/** Everything that was chosen, each row one tap away from being changed. */
export function ReviewStep({ draft, disabled, onEdit }: Props) {
  return <SummaryList disabled={disabled} rows={summary(draft).map(({ step, ...row }) => ({ ...row, onEdit: () => onEdit(step) }))} />;
}
