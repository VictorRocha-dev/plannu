import Link from "next/link";
import { LockIcon } from "@/components/icons";
import { cx } from "@/lib/cx";

/** A small card above the profile (sidebar and phone menu) while the plan is inactive. Collapsed sidebar: just the icon. */
export function PlanInactiveCard({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  if (collapsed) {
    return (
      <Link href="/assinatura" aria-label="Plano inativo. Ativar plano" onClick={onNavigate} className="mb-2 grid size-10 place-items-center rounded-xl bg-signal-soft text-signal-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        <LockIcon aria-hidden="true" className="size-5" />
      </Link>
    );
  }
  return (
    <div className={cx("mb-2 rounded-2xl bg-signal-soft p-3 text-signal-text")}>
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <LockIcon aria-hidden="true" className="size-4 shrink-0" />
        Plano inativo
      </p>
      <p className="mt-0.5 text-[12.5px] leading-snug">Você só consegue ver os seus dados.</p>
      <Link href="/assinatura" onClick={onNavigate} className="mt-2 inline-flex min-h-9 items-center rounded-lg bg-accent px-3 text-[13px] font-semibold text-on-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
        Ativar plano
      </Link>
    </div>
  );
}
