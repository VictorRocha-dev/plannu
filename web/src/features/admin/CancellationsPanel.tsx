import { HeartIcon, CircleAlertIcon } from "@/components/icons";
import { Tag } from "@/components/ui/Chip";
import { EmptyState } from "@/components/ui/EmptyState";
import { brDate } from "@/domain/dates";
import { CANCEL_REASONS, reasonLabel } from "@/features/billing/cancel";
import { PLANS } from "@/features/billing/pricing";
import type { CancellationNote } from "@/server/api/admin";
import { Panel } from "./ui";

/** "Por que cancelaram": how many times each reason came up and the newest answers, without a name. */
export function CancellationsPanel({ notes }: { /** Null when the API could not answer. */ notes: CancellationNote[] | null }) {
  if (!notes?.length) {
    return (
      <Panel id="adm-cancellations" title="Por que cancelaram">
        {notes ? (
          <EmptyState compact icon={HeartIcon} title="Nenhuma resposta ainda" description="Quando alguém cancelar e contar o motivo, ele aparece aqui, sem o nome." />
        ) : (
          <EmptyState compact icon={CircleAlertIcon} title="Respostas indisponíveis agora" description="Não foi possível carregar os motivos. Atualize a página em instantes." />
        )}
      </Panel>
    );
  }
  const counts = CANCEL_REASONS.map((r) => ({ ...r, times: notes.filter((n) => n.reason === r.value).length })).filter((r) => r.times > 0).sort((a, b) => b.times - a.times);
  return (
    <Panel id="adm-cancellations" title="Por que cancelaram" note={notes.length === 1 ? "1 resposta, sem o nome" : `As ${notes.length} respostas mais recentes, sem o nome`}>
      {counts.length ? (
        <ul className="mb-4 flex flex-wrap gap-2" aria-label="Motivos">
          {counts.map((r) => (
            <li key={r.value}>
              <Tag>
                {r.label} <span className="num ml-1 text-ink">{r.times}</span>
              </Tag>
            </li>
          ))}
        </ul>
      ) : null}
      <ul className="divide-y divide-line" aria-label="Respostas">
        {notes.map((n, i) => (
          <li key={i} className="py-3.5 last:pb-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
              <p className="text-[14.5px] font-semibold text-ink">{n.reason ? reasonLabel(n.reason) : "Sem motivo marcado"}</p>
              <p className="num text-[13px] text-ink-muted">
                {n.plan ? `${PLANS[n.plan].label} · ` : ""}
                {brDate(n.day)}
              </p>
            </div>
            {n.comment ? <p className="mt-1 text-[14px] leading-relaxed break-words whitespace-pre-line text-ink-muted">{n.comment}</p> : null}
          </li>
        ))}
      </ul>
    </Panel>
  );
}
