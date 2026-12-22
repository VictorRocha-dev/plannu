import { useId, useRef, useState } from "react";
import { ChevronDownIcon, PencilIcon, ReceiptTextIcon, SparklesIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { MoneyField } from "@/components/ui/MoneyField";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { formatBRL } from "@/domain/money";
import { cx } from "@/lib/cx";
import { MilestonesEditor } from "../MilestonesEditor";
import { shortMoney } from "../status";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { draftMilestones, hasLateMilestone, RECOMMENDED_MONTHS, targetOf, type StepProps } from "./draft";

const MONTHS = [3, 6, 9, 12];
const MONTH_OPTIONS = MONTHS.map((n) => ({
  value: String(n),
  label: (
    <>
      {n}
      <span className="max-sm:hidden"> meses</span>
    </>
  ),
  ariaLabel: n === RECOMMENDED_MONTHS ? `${n} meses, recomendado` : `${n} meses`,
}));
const PREVIEW = 4;

/** How much: typed, or the cost of a month times the months to cover. */
export function TargetStep({ draft, setup, onChange, milestonesOpen }: StepProps & { /** Opens with "Personalizar etapas" unfolded. */ milestonesOpen: boolean }) {
  const name = useId();
  const target = targetOf(draft);
  return (
    <>
      <p className="text-[15px] leading-relaxed text-ink-muted">O mais comum é cobrir 6 meses. Se a sua renda varia de um mês para o outro, vale chegar a 12.</p>
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="sr-only">Como definir o valor</legend>
        <ChoiceCard
          name={name}
          icon={ReceiptTextIcon}
          title="Calcular pelos meus gastos"
          description="Você diz quanto gasta por mês e eu faço a conta."
          checked={draft.targetMode === "expenses"}
          onSelect={() => onChange({ targetMode: "expenses" })}
        >
          <MoneyField label="Quanto você precisa para viver um mês" value={draft.monthlyCost} onChange={(monthlyCost) => onChange({ monthlyCost })} hint="Some moradia, comida, contas, transporte e saúde." />
          <div>
            <p aria-hidden="true" className="mb-1.5 text-[14px] font-medium text-ink">
              Quantos meses cobrir
            </p>
            <SegmentedControl label="Quantos meses cobrir" fullWidth value={String(draft.months)} onChange={(months) => onChange({ months: Number(months) })} options={MONTH_OPTIONS} />
            {/* Same columns as the control, so the tag sits under its option. */}
            <div aria-hidden="true" className="mt-1.5 grid grid-cols-4 px-1">
              {MONTHS.map((n) => (
                <span key={n} className="flex justify-center">
                  {n === RECOMMENDED_MONTHS ? <span className="rounded-full bg-accent-soft px-2 text-[12px] leading-5 font-semibold text-accent-text">Recomendado</span> : null}
                </span>
              ))}
            </div>
          </div>
          <div aria-live="polite" className="num rounded-2xl bg-surface-muted px-4 py-3.5">
            {target ? (
              <>
                <p className="text-[14px] text-ink-muted">
                  {formatBRL(draft.monthlyCost ?? 0)} por {draft.months} meses
                </p>
                <p className="mt-0.5 text-[24px] leading-8 font-semibold tracking-tight text-ink">{formatBRL(target)}</p>
              </>
            ) : (
              <p className="text-[14px] text-ink-muted">Informe o gasto de um mês para ver o valor da reserva.</p>
            )}
          </div>
        </ChoiceCard>
        <ChoiceCard name={name} icon={PencilIcon} title="Definir o valor" description="Você já sabe quanto quer guardar." checked={draft.targetMode === "value"} onSelect={() => onChange({ targetMode: "value" })}>
          <MoneyField label="Valor da reserva" value={draft.target} onChange={(value) => onChange({ target: value })} />
        </ChoiceCard>
        <ChoiceCard name={name} icon={SparklesIcon} title="Calcular com IA" description="Vai olhar seus gastos fixos e sugerir o valor." tag="Em breve" disabled />
      </fieldset>
      {target ? <Milestones draft={draft} setup={setup} onChange={onChange} initiallyOpen={milestonesOpen} /> : null}
    </>
  );
}

/** The first steps at a glance; the whole list and the fields stay folded. */
function Milestones({ draft, setup, onChange, initiallyOpen }: StepProps & { initiallyOpen: boolean }) {
  const id = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [unfolded, setUnfolded] = useState(initiallyOpen);
  // A step past the target blocks the form, so its field has to be visible.
  const open = unfolded || hasLateMilestone(draft);
  const steps = draftMilestones(draft, setup);
  const hidden = steps.length - PREVIEW;
  return (
    <section className="yv-rise rounded-2xl bg-surface-muted p-4">
      {open ? null : (
        <div className="mb-2">
          <h3 className="text-[15px] font-semibold text-ink">Vamos por etapas</h3>
          <ol className="num mt-2.5 flex flex-wrap items-center gap-1.5">
            {steps.slice(0, PREVIEW).map(({ cents }) => (
              <li key={cents}>
                <Tag className="bg-surface! text-ink!">{shortMoney(cents)}</Tag>
              </li>
            ))}
            {hidden > 0 ? <li className="pl-1 text-[14px] text-ink-muted">e mais {hidden}</li> : null}
          </ol>
        </div>
      )}
      <button ref={toggleRef} type="button" aria-expanded={open} aria-controls={id} onClick={() => setUnfolded(!open)} className="flex min-h-10 items-center gap-1.5 rounded-lg text-[14px] font-semibold text-accent-text">
        Personalizar etapas
        <ChevronDownIcon aria-hidden="true" className={cx("size-[18px] transition-transform", open && "rotate-180")} />
      </button>
      <div id={id} hidden={!open} className="mt-2">
        {open ? <MilestonesEditor rows={draft.milestones} target={targetOf(draft)} onChange={(milestones) => onChange({ milestones })} /> : null}
      </div>
      {draft.ownMilestones ? (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p className="text-[14px] leading-5 text-ink-muted">Você personalizou as etapas.</p>
          <Button
            size="sm"
            variant="ghost"
            className="-mx-2"
            onClick={() => {
              onChange({ milestones: null });
              toggleRef.current?.focus();
            }}
          >
            Usar etapas sugeridas
          </Button>
        </div>
      ) : null}
    </section>
  );
}
