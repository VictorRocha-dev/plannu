import { useId } from "react";
import { BanknoteIcon, ReceiptTextIcon, ShapesIcon, SparklesIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import css from "@/components/wizard/wizard.module.css";

const HOW_IT_WORKS = [
  { icon: BanknoteIcon, title: "Escolha um valor", text: "O que você quer organizar no mês." },
  { icon: ShapesIcon, title: "Divida em partes", text: "Como contas fixas, dia a dia e lazer." },
  { icon: ReceiptTextIcon, title: "Lance seus gastos", text: "Em cada um, escolha a parte dele." },
];

export function IntroStep() {
  const name = useId();
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">É um plano simples para o seu dinheiro. Você vê quanto ainda pode gastar em cada parte do mês.</p>
      <div>
        <h3 className="text-[15px] font-semibold text-ink">Como funciona</h3>
        <ol className="mt-3 grid gap-3 sm:grid-cols-3">
          {HOW_IT_WORKS.map(({ icon: Icon, title, text }, i) => (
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
        </ol>
      </div>
      <ChoiceCard name={name} icon={SparklesIcon} title="Criar com IA" description="Vai montar as partes e os valores com você." tag="Em breve" disabled />
    </>
  );
}
