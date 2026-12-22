import { DateField } from "@/components/ui/DateField";
import { TextField } from "@/components/ui/Field";
import { PercentField } from "@/components/ui/PercentField";
import { Select } from "@/components/ui/Select";
import type { IsoDate } from "@/domain/dates";
import { INDEX_KINDS, type FixedProduct, type IndexKind } from "@/domain/investments";
import { INDEX_NAMES, PRODUCT_NAMES, PRODUCT_ORDER } from "./classes";

export type FixedValues = { product: FixedProduct; index: IndexKind; rate: number | null; maturity: IsoDate | ""; name: string };

const PRODUCTS = PRODUCT_ORDER.map((value) => ({ value, label: PRODUCT_NAMES[value] }));
const INDEXES = INDEX_KINDS.filter((k) => k !== "savings").map((value) => ({ value, label: INDEX_NAMES[value] }));

const RATE_LABELS: Record<Exclude<IndexKind, "savings">, string> = { cdi: "Percentual do CDI", selic: "Percentual da Selic", prefixed: "Taxa ao ano", ipca: "Taxa ao ano, além do IPCA" };

type Props = FixedValues & { onChange: (patch: Partial<FixedValues>) => void; nameHint?: string };

/** What a fixed income investment is and how it yields. The words are the ones in the bank's app. */
export function FixedFields({ product, index, rate, maturity, name, onChange, nameHint }: Props) {
  const savings = product === "savings";
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Select label="O que é" options={PRODUCTS} value={product} onChange={(value) => onChange({ product: value as FixedProduct })} />
      {savings ? (
        <p className="self-end rounded-xl bg-surface-muted px-3.5 py-2.5 text-[14px] leading-5 text-ink-muted sm:min-h-11">A poupança tem o rendimento dela. O Plannu acompanha sozinho.</p>
      ) : (
        <Select label="Como rende" options={INDEXES} value={index} onChange={(value) => onChange({ index: value as IndexKind })} />
      )}
      {savings ? null : (
        <>
          <PercentField
            key={index}
            label={RATE_LABELS[index as Exclude<IndexKind, "savings">]}
            value={rate}
            onChange={(value) => onChange({ rate: value })}
            maxPercent={index === "cdi" || index === "selic" ? 500 : 100}
            hint={index === "cdi" ? "Aparece no app do banco, como 100% ou 110% do CDI." : undefined}
          />
          <DateField label="Vencimento (se tiver)" value={maturity} onChange={(value) => onChange({ maturity: value })} hint="Deixe em branco se não tiver." />
        </>
      )}
      <TextField
        label="Nome"
        className="sm:col-span-2"
        value={name}
        autoComplete="off"
        maxLength={80}
        onChange={(e) => onChange({ name: e.target.value })}
        error={name.trim() ? null : "Informe um nome."}
        hint={nameHint ?? "Como você quer ver na lista."}
      />
    </div>
  );
}
