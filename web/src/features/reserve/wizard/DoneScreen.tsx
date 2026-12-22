import { TrophyIcon } from "@/components/icons";
import { shortMoney } from "../status";
import { draftMilestones, type Draft, type Setup } from "./draft";

/** After the reserve is created: the first small goal, never how far the target is. */
export function DoneScreen({ draft, setup }: { draft: Draft; setup: Setup }) {
  const steps = draftMilestones(draft, setup);
  const next = steps.find((m) => m.state === "current");
  const started = steps.some((m) => m.state === "reached");
  if (!next) return <p className="text-[16px] leading-relaxed text-ink-muted">Você já tem o valor que queria guardar. Agora é só deixar a reserva no lugar até precisar.</p>;
  return (
    <>
      <p className="text-[16px] leading-relaxed text-ink-muted">{started ? "Você já começou bem. Continue no seu ritmo." : "O mais importante você já fez: começar. Guarde quanto puder, no seu ritmo."}</p>
      <div className="num flex items-center gap-4 rounded-2xl bg-surface-muted p-5">
        <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
          <TrophyIcon variant="bold" className="size-6" />
        </span>
        <div className="min-w-0">
          <p className="text-[20px] leading-7 font-semibold tracking-tight text-ink">
            {started ? "Próxima etapa" : "Primeira etapa"}: {shortMoney(next.cents)}
          </p>
          <p className="mt-0.5 text-[14.5px] leading-5 text-ink-muted">Cada etapa é uma conquista.</p>
        </div>
      </div>
    </>
  );
}
