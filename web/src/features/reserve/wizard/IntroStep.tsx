import { BriefcaseIcon, CarIcon, HeartPulseIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import css from "@/components/wizard/wizard.module.css";

const EXAMPLES = [
  { icon: HeartPulseIcon, title: "Saúde", text: "Um exame ou um remédio fora do plano." },
  { icon: CarIcon, title: "Carro ou casa", text: "Um conserto que não dá para adiar." },
  { icon: BriefcaseIcon, title: "Ficar sem renda", text: "Tempo para se reorganizar com calma." },
];

export function IntroStep() {
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">É um dinheiro guardado só para imprevistos. Quando algo acontece, você usa a reserva e o gasto não vira dívida.</p>
      <div>
        <h3 className="text-[15px] font-semibold text-ink">Ela ajuda em momentos como estes</h3>
        <ul className="mt-3 grid gap-3 sm:grid-cols-3">
          {EXAMPLES.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className={cx(css.item, "flex items-center gap-4 rounded-2xl bg-surface-muted p-4 sm:flex-col sm:items-start")} style={{ animationDelay: `${120 + i * 90}ms` }}>
              <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
                <Icon variant="bold" className="size-6" />
              </span>
              <div className="min-w-0">
                <p className="text-[15px] leading-6 font-semibold text-ink">{title}</p>
                <p className="text-[14px] leading-5 text-ink-muted">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
