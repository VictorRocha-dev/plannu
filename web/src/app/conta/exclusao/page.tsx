import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { YelScene } from "@/components/brand/YelScene";
import { CenteredCard } from "@/components/layout/CenteredCard";
import { deletionDateLabel } from "@/domain/account";
import { currentAccount, pageUser } from "@/server/session";
import { DeletionActions } from "./DeletionActions";

export const metadata: Metadata = { title: "Exclusão da conta" };

/** Where an account that waits for its deletion lands, whatever page it asks for: the date, the way back and the data. */
export default async function DeletionPage() {
  await pageUser({ allowDeleting: true });
  const account = await currentAccount();
  if (!account.deletionScheduledFor) redirect("/");
  return (
    <CenteredCard>
      <div className="flex justify-center">
        <YelScene variant="waiting" size={150} />
      </div>
      <h2 className="mt-2 text-center text-[24px] font-semibold tracking-tight text-ink">Sua conta será excluída em {deletionDateLabel(account.deletionScheduledFor)}</h2>
      <p className="mt-2 text-center text-[14.5px] leading-relaxed text-ink-muted">
        Até lá o acesso fica fechado e a assinatura cancelada. Mudou de ideia? É só voltar atrás e tudo continua como estava. Se quiser guardar seus dados, baixe uma cópia agora.
      </p>
      <DeletionActions />
    </CenteredCard>
  );
}
