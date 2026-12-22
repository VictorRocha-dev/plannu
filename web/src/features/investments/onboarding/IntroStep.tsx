import { ChartPieIcon, SearchIcon, TrendingUpIcon } from "@/components/icons";
import css from "@/components/wizard/wizard.module.css";
import { cx } from "@/lib/cx";

const SHOWN = [
  { icon: TrendingUpIcon, title: "Quanto vale e rendeu", text: "Tudo somado, com os preços do dia." },
  { icon: ChartPieIcon, title: "Como está dividido", text: "Por tipo e por setor, com gráficos." },
  { icon: SearchIcon, title: "Explore antes", text: "Preço e gráfico de qualquer ação, fundo ou moeda." },
];

export function IntroStep() {
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">
        Você marca o que tem, adiciona cada investimento e pronto. São poucos passos, e dá para pular o que não tiver agora. Nada é comprado ou vendido por aqui.
      </p>
      <ul className="grid gap-3 sm:grid-cols-3">
        {SHOWN.map(({ icon: Icon, title, text }, i) => (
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
    </>
  );
}
