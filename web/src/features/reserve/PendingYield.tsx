import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { brDate, type IsoDate } from "@/domain/dates";
import { formatBRL } from "@/domain/money";
import type { Account } from "@/domain/types";
import { cx } from "@/lib/cx";
import type { Reserve } from "@/server/api/reserve";
import { PostYieldDialog } from "./PostYieldDialog";

/** What the reserve earned since the last posting, with the way to post it. Nothing while there is no yield. */
export function PendingYield({ reserve, accounts, className }: { reserve: Reserve; /** Linked accounts that can take the yield. */ accounts: Account[]; className?: string }) {
  const { plan, pending_yield_cents: pending } = reserve;
  const [posting, setPosting] = useState(false);
  if (pending <= 0) return null;
  const since: IsoDate = plan.yield_since;
  return (
    <div className={cx("rounded-2xl bg-surface-muted px-4 py-3.5", className)}>
      <p className="num text-[14.5px] leading-relaxed text-ink">
        Rendeu cerca de <strong className="font-semibold">{formatBRL(pending)}</strong> desde {brDate(since)}.
      </p>
      <p className="mt-0.5 text-[13.5px] leading-relaxed text-ink-muted">{plan.yield_kind === "savings" ? "Estimativa sem a TR. Confira com o banco." : "Estimativa antes do imposto de renda. Confira com o banco."}</p>
      {accounts.length ? (
        <Button size="sm" className="mt-3" onClick={() => setPosting(true)}>
          Lançar rendimento
        </Button>
      ) : null}
      {posting ? <PostYieldDialog estimate={pending} accounts={accounts} onClose={() => setPosting(false)} /> : null}
    </div>
  );
}
