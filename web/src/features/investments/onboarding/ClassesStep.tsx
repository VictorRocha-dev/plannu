import { useId } from "react";
import { StarIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ChoiceCard } from "@/components/wizard/ChoiceCard";
import { CLASS_INFO, CLASS_ORDER } from "../classes";
import { toggleClass, toggleWatchOnly, type Draft } from "./draft";

type Props = { draft: Draft; onChange: (next: Draft) => void; /** "Adicionar depois": only the account is kept. */ onLater: () => void };

/** Every kind the person has or wants to start, as many as they like; or none, only to follow the market. */
export function ClassesStep({ draft, onChange, onLater }: Props) {
  const name = useId();
  const count = draft.classes.length;
  return (
    <>
      <p className="-mt-2 text-[15px] leading-relaxed text-ink-muted">Marque tudo o que você já tem ou quer começar. Depois, um passo curto para cada um.</p>
      <fieldset className="flex min-w-0 flex-col gap-3">
        <legend className="sr-only">Tipos de investimento</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {CLASS_ORDER.map((c) => {
            const info = CLASS_INFO[c];
            return <ChoiceCard key={c} multiple name={name} icon={info.icon} title={info.title} description={info.description} checked={draft.classes.includes(c)} onSelect={() => onChange(toggleClass(draft, c))} />;
          })}
        </div>
        <div className="flex items-center gap-3 py-1 text-[13px] text-ink-subtle" aria-hidden="true">
          <span className="h-px flex-1 bg-line" />
          ou
          <span className="h-px flex-1 bg-line" />
        </div>
        <ChoiceCard multiple name={name} icon={StarIcon} title="Ainda não tenho, quero só acompanhar" description="Explore o mercado e siga favoritos. Você adiciona quando quiser." checked={draft.watchOnly} onSelect={() => onChange(toggleWatchOnly(draft))} />
      </fieldset>
      <p aria-live="polite" className="sr-only">
        {draft.watchOnly ? "Só acompanhar." : count ? `${count} ${count === 1 ? "tipo marcado" : "tipos marcados"}.` : ""}
      </p>
      <Button variant="ghost" className="-my-2 self-start" onClick={onLater}>
        Adicionar depois
      </Button>
    </>
  );
}
