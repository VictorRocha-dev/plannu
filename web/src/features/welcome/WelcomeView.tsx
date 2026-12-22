import Link from "next/link";
import { AuthFrame } from "@/app/login/AuthFrame";
import { buttonClasses } from "@/components/ui/Button";
import { PLANS, TRIAL_DAYS } from "@/features/billing/pricing";
import { formatBRL } from "@/domain/money";

const LINKS = [
  { href: "/precos", label: "Preços" },
  { href: "/termos", label: "Termos de uso" },
  { href: "/privacidade", label: "Política de privacidade" },
];

/** The home for visitors: what Plannu is and the ways in. Signed-in users get the overview instead. */
export function WelcomeView() {
  return (
    <AuthFrame>
      <h2 className="text-[24px] font-semibold tracking-tight text-ink">Bem-vindo ao Plannu</h2>
      <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-muted">
        Teste grátis por {TRIAL_DAYS} dias, sem cartão. Depois, {formatBRL(PLANS.monthly.monthlyCents)}/mês ou {formatBRL(PLANS.yearly.monthlyCents)}/mês no plano anual.
      </p>
      <div className="mt-7 flex flex-col gap-3">
        <Link href="/login" className={buttonClasses("primary", "lg", "w-full")}>
          Começar teste grátis
        </Link>
        <Link href="/login" className={buttonClasses("secondary", "lg", "w-full")}>
          Já tenho conta
        </Link>
      </div>
      <nav aria-label="Mais informações" className="mt-7 flex flex-wrap gap-x-5 gap-y-2 border-t border-line pt-5 text-[13.5px]">
        {LINKS.map((l) => (
          <Link key={l.href} href={l.href} className="font-medium text-ink-muted underline-offset-2 hover:text-ink hover:underline">
            {l.label}
          </Link>
        ))}
      </nav>
    </AuthFrame>
  );
}
