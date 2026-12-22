import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/brand/Logo";
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, InfoIcon } from "@/components/icons";
import { buttonClasses } from "@/components/ui/Button";
import { formatBRL } from "@/domain/money";
import { PLANS, PRODUCT_NAME, TRIAL_DAYS } from "./pricing";

const PRICE = formatBRL(PLANS.monthly.chargeCents);

const INCLUDED = [
  "Contas, cartões e faturas",
  "Lançamentos, parcelas e contas fixas",
  "Orçamento por partes da renda",
  "Reserva de emergência com rendimento",
  "Investimentos e carteira",
  "Importação de extratos OFX e CSV e de notas da B3",
  "Relatórios, agenda e exportação dos seus dados",
];

const PAYS_FOR = ["O servidor e o banco de dados que guardam as suas contas", "O envio dos e-mails de acesso", "A manutenção e a evolução do app"];

const YOU_NEED = [
  "Um servidor que rode Docker",
  "Postgres, Keycloak (o login), a API e o app web, todos descritos no repositório",
  "Alguma familiaridade para instalar, atualizar e fazer as cópias de segurança",
];

const FAQ: { q: string; a: ReactNode }[] = [
  {
    q: "Como funciona o teste grátis?",
    a: `No nosso servidor, você usa o ${PRODUCT_NAME} completo por ${TRIAL_DAYS} dias, sem informar cartão. Se assinar durante o teste, a primeira cobrança vence só quando ele termina.`,
  },
  {
    q: "Posso cancelar quando quiser?",
    a: "Sim, em Assinatura, a qualquer momento e sem multa. Você continua usando até o fim do período já pago e não há nova cobrança.",
  },
  {
    q: "O que acontece com os meus dados depois do teste?",
    a: "Eles continuam guardados, com a mesma proteção de antes. Sem assinatura, a conta fica em modo somente leitura: você vê e exporta tudo, mas não edita. Para voltar a editar, é só assinar. Contas de teste sem assinatura podem ser excluídas depois de pelo menos 30 dias do fim do teste, então exporte seus dados se não for continuar.",
  },
  {
    q: "Tem reembolso?",
    a: "Sim. Se pedir em até 7 dias depois do pagamento, devolvemos o valor integral. Escreva para o contato indicado nos Termos de uso.",
  },
  {
    q: "Quais são as formas de pagamento?",
    a: "Pix, boleto ou cartão de crédito. O pagamento é feito na página segura do Asaas, nosso parceiro de cobrança, e não guardamos o número do seu cartão.",
  },
  {
    q: "O Plannu conecta com o meu banco?",
    a: "Não sozinho. O Open Finance entra pelo seu assistente de IA: você conecta o Belvo (somente leitura) e o Plannu a ele e pede para trazer os lançamentos. O passo a passo está em Configurações, em Conectar o Open Finance. Você também pode importar extratos OFX ou CSV e as notas da B3.",
  },
  {
    q: "O Plannu é de código aberto mesmo?",
    a: "Sim. O código é aberto e qualquer pessoa pode hospedar o Plannu no próprio servidor, de graça. A assinatura é para quem prefere que a gente cuide do servidor.",
  },
];

/** /precos: the two ways to use Plannu (our server, or yours), what the fee pays for and the common questions. */
export function PricingView({ sourceUrl }: { sourceUrl: string | null }) {
  return (
    <div className="min-h-dvh bg-page text-ink">
      <header className="bg-nav">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-3 sm:px-6">
          <Link href="/" aria-label={`${PRODUCT_NAME}, início`} className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
            <Logo height={40} />
          </Link>
          <Link href="/login" className="rounded-lg px-3 py-2 text-[14.5px] font-semibold text-nav-text hover:bg-nav-hover focus-visible:outline-2 focus-visible:outline-white">
            Entrar
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 py-10 sm:px-6 sm:py-14">
        <div className="max-w-2xl">
          <h1 className="text-[30px] leading-tight font-semibold tracking-tight sm:text-[38px]">Use no nosso servidor ou no seu.</h1>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-muted">
            O {PRODUCT_NAME} é de código aberto. Quem prefere não cuidar de servidor assina por {PRICE} por mês. Quem prefere cuidar de tudo hospeda por conta própria, de graça.
          </p>
        </div>

        <div className="mt-9 grid gap-5 lg:grid-cols-2">
          <section id="no-nosso-servidor" aria-labelledby="hosted-title" className="flex scroll-mt-6 flex-col rounded-3xl border border-line bg-surface p-6 sm:p-8">
            <h2 id="hosted-title" className="text-[18px] font-semibold tracking-tight">
              No nosso servidor
            </h2>
            <p className="mt-1 text-[14.5px] text-ink-muted">A gente cuida de tudo. Você só usa.</p>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-2">
              <span className="num text-[44px] leading-none font-semibold tracking-tight">{PRICE}</span>
              <span className="text-[16px] text-ink-muted">por mês</span>
            </p>
            <p className="mt-3 text-[14.5px] text-ink-muted">
              {TRIAL_DAYS} dias grátis, sem cartão. Depois, {PRICE} por mês. Cancele quando quiser.
            </p>

            <h3 className="mt-6 text-[14px] font-semibold text-ink">O que o valor paga</h3>
            <List items={PAYS_FOR} />
            <h3 className="mt-5 text-[14px] font-semibold text-ink">O que está incluído</h3>
            <List items={INCLUDED} />
            <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">
              <InfoIcon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              Seus dados têm a mesma proteção no teste e na assinatura.
            </p>

            <div className="mt-auto pt-8">
              <Link href="/login" className={buttonClasses("primary", "lg", "w-full")}>
                Começar {TRIAL_DAYS} dias grátis
              </Link>
              <p className="mt-3 text-center text-[13px] text-ink-subtle">Pix, boleto ou cartão quando assinar.</p>
            </div>
          </section>

          <section id="no-seu-servidor" aria-labelledby="self-title" className="flex scroll-mt-6 flex-col rounded-3xl border border-line bg-surface p-6 sm:p-8">
            <h2 id="self-title" className="text-[18px] font-semibold tracking-tight">
              No seu servidor
            </h2>
            <p className="mt-1 text-[14.5px] text-ink-muted">Você instala e cuida. O código é aberto.</p>
            <p className="mt-6 flex flex-wrap items-baseline gap-x-2">
              <span className="num text-[44px] leading-none font-semibold tracking-tight">Grátis</span>
            </p>
            <p className="mt-3 text-[14.5px] text-ink-muted">Sem limite de tempo e sem assinatura. Os dados ficam no seu servidor, e você responde por eles.</p>

            <h3 className="mt-6 text-[14px] font-semibold text-ink">O que você precisa</h3>
            <List items={YOU_NEED} />
            <p className="mt-5 flex items-start gap-2.5 rounded-2xl bg-surface-muted px-4 py-3 text-[14px] text-ink-muted">
              <InfoIcon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
              Quem hospeda por conta própria é responsável pelos dados e pela segurança do servidor. Nós não temos acesso a ele.
            </p>

            <div className="mt-auto pt-8">
              {sourceUrl ? (
                <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "lg", "w-full")}>
                  Hospedar por conta própria
                  <ArrowUpRightIcon aria-hidden="true" className="size-5" />
                  <span className="sr-only"> (abre em nova aba)</span>
                </a>
              ) : (
                <p className="text-center text-[14px] text-ink-muted">O código será publicado em breve. Quando estiver no ar, o botão para hospedar por conta própria aparece aqui.</p>
              )}
            </div>
          </section>
        </div>

        <section aria-labelledby="faq-title" className="mt-12 max-w-3xl">
          <h2 id="faq-title" className="text-[22px] font-semibold tracking-tight">
            Perguntas frequentes
          </h2>
          <div className="mt-4 divide-y divide-line rounded-3xl border border-line bg-surface">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group px-5 sm:px-6">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15.5px] font-semibold rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDownIcon aria-hidden="true" className="size-5 shrink-0 text-ink-subtle transition-transform group-open:rotate-180" />
                </summary>
                <p className="pb-5 text-[14.5px] leading-relaxed text-ink-muted">{a}</p>
              </details>
            ))}
          </div>
          <p className="mt-6 text-[13.5px] text-ink-subtle">
            Veja também os <Link href="/termos" className="font-medium text-accent-text underline">Termos de uso</Link> e a <Link href="/privacidade" className="font-medium text-accent-text underline">Política de privacidade</Link>.
          </p>
        </section>
      </main>
    </div>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="mt-3 grid gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[15px]">
          <span aria-hidden="true" className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-text">
            <CheckIcon className="size-3.5" />
          </span>
          {item}
        </li>
      ))}
    </ul>
  );
}
