import { withBase } from "@/config/app-base";
import Link from "next/link";
import { ArrowRightIcon, CreditCardIcon, DownloadIcon, LogOutIcon, MailIcon, ShieldCheckIcon, TrashIcon, UserIcon } from "@/components/icons";
import { panelClasses } from "@/components/layout/Page";
import { buttonClasses } from "@/components/ui/Button";
import { brDate } from "@/domain/dates";
import { deletionDateLabel } from "@/domain/account";
import { Section } from "@/features/settings/Section";
import { signOutAction } from "@/server/auth-actions";
import { DeleteAccountForm, NameForm } from "./AccountForms";

export type AccountProfile = { name: string | null; email: string; image: string | null; local: boolean };

type Props = {
  profile: AccountProfile;
  /** The owner released this person's access: said once, quietly, instead of the subscription card. */
  freeAccess?: { until: string | null } | null;
  /** The server charges (it does not when self-hosted, nor for the owner): the subscription card only exists then. */
  billing: boolean;
  /** The account of the owner of the server: the API refuses to delete it, so the screen says so instead of offering it. */
  protectedAccount?: boolean;
  /** When the data would be deleted if the person asked now (ISO instant). */
  deletionDate: string;
};

/** "Minha conta": profile, how the person signs in, the subscription at a glance, a copy of the data and the deletion. */
export function AccountView({ profile, billing, freeAccess = null, protectedAccount = false, deletionDate }: Props) {
  const shown = profile.name ?? profile.email;
  return (
    <div className="space-y-5">
      <section className={panelClasses}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-4">
          {profile.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- Google profile photo
            <img src={profile.image} alt="" referrerPolicy="no-referrer" className="size-16 shrink-0 rounded-full object-cover" />
          ) : (
            <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center rounded-full bg-accent text-[24px] font-semibold text-on-accent">
              {shown.slice(0, 1).toUpperCase()}
            </span>
          )}
          <div className="min-w-[12rem] flex-1">
            <p className="truncate text-[18px] leading-7 font-semibold tracking-tight text-ink">{shown}</p>
            <p className="truncate text-[14.5px] text-ink-muted">{profile.local ? "Login desativado neste ambiente" : profile.email}</p>
          </div>
          {profile.local ? null : (
            <form action={signOutAction}>
              <button type="submit" className={buttonClasses("secondary")}>
                <LogOutIcon aria-hidden="true" className="size-5" />
                Sair
              </button>
            </form>
          )}
        </div>
        <div className="mt-6 border-t border-line pt-6">
          <NameForm name={profile.name ?? ""} />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="Como você entra" description="Seu acesso ao Plannu" icon={MailIcon}>
          <p className="text-[14px] leading-relaxed text-ink-muted">
            Você entra com a conta Google ou por um link enviado ao e-mail <strong className="font-semibold text-ink">{profile.email}</strong>. Não há senha para guardar. O e-mail da conta não muda por aqui.
          </p>
        </Section>
        {freeAccess ? (
          <Section title="Acesso gratuito" description="Liberado pelo dono do Plannu" icon={CreditCardIcon}>
            <p className="text-[14px] leading-relaxed text-ink-muted">Você usa tudo sem pagar{freeAccess.until ? `, até ${brDate(freeAccess.until)}` : ""}.</p>
          </Section>
        ) : null}
        {billing ? (
          <Section title="Assinatura" description="Plano e pagamentos" icon={CreditCardIcon}>
            <Link href="/assinatura" className={buttonClasses("soft")}>
              Ver assinatura
              <ArrowRightIcon aria-hidden="true" className="size-5" />
            </Link>
          </Section>
        ) : null}
        <Section title="Seus dados" description="Uma cópia de tudo o que está na sua conta" icon={ShieldCheckIcon}>
          <p className="mb-4 text-[14px] leading-relaxed text-ink-muted">Arquivo ZIP com cada tabela em JSON e os anexos dos lançamentos.</p>
          <a href={withBase("/api/conta/exportar")} className={buttonClasses("soft")} download>
            <DownloadIcon aria-hidden="true" className="size-5" />
            Exportar meus dados
          </a>
        </Section>
      </div>

      <div id="excluir" className="scroll-mt-6">
        <Section title="Excluir minha conta" description="Você tem 7 dias para voltar atrás" icon={TrashIcon}>
          {protectedAccount ? (
            <p className="flex items-center gap-2 text-[14px] text-ink-muted">
              <UserIcon aria-hidden="true" className="size-5 shrink-0" />
              Esta é a conta do dono do Plannu e não pode ser excluída.
            </p>
          ) : (
            <DeleteAccountForm date={deletionDateLabel(deletionDate)} />
          )}
        </Section>
      </div>
    </div>
  );
}
