"use client";

import { pageClasses } from "@/components/layout/Page";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useWriteAccess } from "@/components/ui/WriteAccess";

/** What a wizard screen shows while the plan is inactive and there is nothing created yet: the invitation, not the first step. */
export function NoPlanYet({ what, action }: { what: string; action: string }) {
  const { invite } = useWriteAccess();
  return (
    <div className={pageClasses}>
      <div className="rounded-3xl border border-line bg-surface">
        <EmptyState mascot title={`Você ainda não criou ${what}`} description="Com o plano inativo dá para ver tudo, mas não criar nada novo." action={<Button variant="primary" onClick={invite}>{action}</Button>} />
      </div>
    </div>
  );
}
