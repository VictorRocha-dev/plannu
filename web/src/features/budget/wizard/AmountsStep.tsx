import { useState } from "react";
import { FREE_ICON, FREE_NAME, PartMark } from "@/components/finance/PartMark";
import { Button } from "@/components/ui/Button";
import { MoneyField } from "@/components/ui/MoneyField";
import { PercentField } from "@/components/ui/PercentField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { shortMoney } from "../../reserve/status";
import { activeParts, emptyParts, freeOf, partsTotal, percentOf, roomFor, setAmount, setPercent, suggestDivision, type Draft, type StepProps } from "./draft";
import { textMoney } from "./script";

type Unit = "money" | "percent";
const UNITS: { value: Unit; label: string }[] = [
  { value: "money", label: "Em reais" },
  { value: "percent", label: "Em porcentagem" },
];

const names = new Intl.ListFormat("pt-BR", { type: "conjunction" });
const shares = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });

/** The total is handed out to the parts, with what is left following the typing. */
export function AmountsStep({ draft, onChange }: StepProps) {
  /** Part whose typed value was lowered to what was left. */
  const [limited, setLimited] = useState<{ key: string; text: string } | null>(null);
  const [unit, setUnit] = useState<Unit>(() => (activeParts(draft).some((p) => p.percent !== null) ? "percent" : "money"));
  const suggested = suggestDivision(draft);

  const change = (key: string, typed: number | null) => {
    const next = unit === "money" ? setAmount(draft, key, typed) : setPercent(draft, key, typed);
    const part = next.parts.find((p) => p.key === key);
    const amount = part?.amount ?? 0;
    const fits = unit === "money" ? (typed ?? 0) <= amount : typed === null || part?.percent === typed;
    const filled = amount > 0 && amount === roomFor(draft, key);
    setLimited(fits ? null : { key, text: filled ? `Só restavam ${textMoney(amount)}, então coloquei esse valor.` : "Tudo já foi distribuído. Diminua outra parte para usar aqui." });
    onChange(next);
  };

  return (
    <div className="num">
      {/* Stays in sight while the user types in a long list. */}
      <div className="sticky top-0 z-10 -mt-2 bg-surface pt-2 pb-4">
        <SegmentedControl
          label="Como dividir"
          options={UNITS}
          value={unit}
          onChange={(next) => {
            setLimited(null);
            setUnit(next);
          }}
          size="sm"
          fullWidth
          className="mb-4"
        />
        <Counter draft={draft} percent={unit === "percent"} />
      </div>
      <div className="overflow-hidden rounded-2xl border border-line">
        <ul className="divide-y divide-line">
          {activeParts(draft).map((part) => {
            const { key, name, icon, color, amount } = part;
            return (
              <li key={key} className="p-3 sm:px-4">
                <div className="flex items-center gap-3">
                  <PartMark icon={icon} color={color} size={40} className="max-[359px]:hidden" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15.5px] leading-6 font-semibold text-ink [overflow-wrap:anywhere]">{name}</p>
                    {unit === "percent" && amount ? <p className="text-[14px] leading-5 text-ink-muted">{textMoney(amount)}</p> : null}
                  </div>
                  {unit === "money" ? (
                    <MoneyField className="w-36 shrink-0 sm:w-40 [&_input]:scroll-mt-40" label={`Valor para ${name}`} hideLabel value={amount} onChange={(cents) => change(key, cents)} />
                  ) : (
                    <PercentField className="w-28 shrink-0 [&_input]:h-11 [&_input]:scroll-mt-40" label={`Porcentagem para ${name}`} hideLabel placeholder="0" value={percentOf(draft, part)} onChange={(rate) => change(key, rate)} />
                  )}
                </div>
                {limited?.key === key ? (
                  <p role="status" className="yv-rise mt-2 text-[14px] leading-5 text-ink">
                    {limited.text}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-3 border-t border-line bg-surface-muted p-3 sm:px-4">
          <PartMark icon={FREE_ICON} size={40} className="max-[359px]:hidden" />
          <div className="min-w-0 flex-1">
            <p className="text-[15.5px] leading-6 font-semibold text-ink">{FREE_NAME}</p>
            <p className="text-[14px] leading-5 text-ink-muted">O que sobrar fica aqui.</p>
          </div>
          <p className="shrink-0 text-[18px] leading-7 font-semibold tracking-tight text-ink">{shortMoney(Math.max(0, freeOf(draft)))}</p>
        </div>
      </div>
      {suggested === draft ? null : (
        <Button
          variant="ghost"
          className="mt-2 -ml-2 text-accent-text!"
          onClick={() => {
            setLimited(null);
            onChange(suggested);
          }}
        >
          Sugerir uma divisão
        </Button>
      )}
      <p role="status" className="mt-2 text-[14px] leading-5 text-ink-muted empty:hidden">
        {missingText(draft)}
      </p>
    </div>
  );
}

/** What still keeps the step from going on. Past the total, the counter says it. */
function missingText(draft: Draft): string | null {
  const empty = emptyParts(draft);
  const free = freeOf(draft);
  if (!empty.length || free < 0) return null;
  const which = empty.length > 3 ? `${empty.length} partes` : names.format(empty.map((p) => p.name));
  if (free > 0) return `Para continuar, escolha o valor de ${which}.`;
  return `${which} ainda ${empty.length > 1 ? "estão" : "está"} sem valor. Diminua outra parte, ou volte e desmarque o que não vai usar.`;
}

/** What is left to hand out, and a bar with one segment for each part. */
function Counter({ draft, percent }: { draft: Draft; percent: boolean }) {
  const free = freeOf(draft);
  const left = percent && draft.total ? `${shares.format(free / draft.total)} (${shortMoney(free)})` : shortMoney(free);
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <p aria-live="polite" className="text-[17px] leading-7 font-semibold text-ink">
          {free > 0 ? `Falta distribuir ${left}` : free === 0 ? "Tudo distribuído" : `As partes somam ${shortMoney(partsTotal(draft))}`}
        </p>
        <p className="text-[14px] leading-5 text-ink-muted">de {shortMoney(draft.total ?? 0)}</p>
      </div>
      <div aria-hidden="true" className="mt-2 flex h-2 overflow-hidden rounded-full">
        {activeParts(draft).map(({ key, color, amount }) => (
          <Segment key={key} cents={amount ?? 0} color={`#${color}`} />
        ))}
        <Segment cents={Math.max(0, free)} color="var(--yv-border)" />
      </div>
      {free < 0 ? <p className="mt-2 text-[14px] leading-5 text-ink">O valor do mês ficou menor. Diminua {textMoney(-free)} em uma ou mais partes para continuar.</p> : null}
    </>
  );
}

/** Its width is its share of the line, so all of them move together. The gap is inside, so an empty part leaves none. */
const Segment = ({ cents, color }: { cents: number; color: string }) => (
  <span className="min-w-0 overflow-hidden transition-[flex-grow] duration-500 ease-out motion-reduce:transition-none [&:last-child>span]:mr-0" style={{ flex: `${cents} 1 0px` }}>
    <span className="mr-0.5 block h-full" style={{ background: color }} />
  </span>
);
