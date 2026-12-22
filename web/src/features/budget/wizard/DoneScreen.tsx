import { CalendarIcon, ReceiptTextIcon } from "@/components/icons";

const NEXT = [
  { icon: ReceiptTextIcon, title: "Nos próximos gastos", text: "Ao lançar, escolha a parte no campo “Orçamento”." },
  { icon: CalendarIcon, title: "No que você já lançou neste mês", text: "Escolha a parte de cada gasto na página do orçamento." },
];

/** After the budget is created: where the parts are used from now on. */
export function DoneScreen() {
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">Agora é só usar. Dá para mudar tudo quando quiser.</p>
      <ul className="divide-y divide-line rounded-2xl bg-surface-muted px-4 sm:px-5">
        {NEXT.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-center gap-4 py-4">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
              <Icon variant="bold" className="size-[22px]" />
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
