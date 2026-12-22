import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRightIcon, ArrowUpRightIcon, EyeIcon, LandmarkIcon, LockIcon, MessageTextIcon, WalletIcon, type IconType } from "@/components/icons";
import { panelClasses } from "@/components/layout/Page";
import { buttonClasses } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Chip";
import { BELVO_CONNECTOR_URL } from "@/config/public-links";
import { cx } from "@/lib/cx";
import { Section } from "../Section";
import { CopyButton } from "./CopyButton";

const PROMPTS = [
  {
    title: "Trazer os últimos lançamentos",
    text: "Use o Belvo para buscar os meus lançamentos bancários dos últimos 30 dias. Compare com os que já estão no Plannu e me mostre só os que faltam. Só registre no Plannu depois que eu confirmar.",
  },
  {
    title: "Conferir duplicados",
    text: "Veja no Plannu os meus lançamentos deste mês e aponte os que parecem repetidos ou com valor diferente do que aparece no meu banco, pelo Belvo.",
  },
  {
    title: "Conferir os saldos",
    text: "Traga pelo Belvo o saldo atual das minhas contas e compare com o saldo de cada conta no Plannu. Me diga onde há diferença.",
  },
];

const SEES = [
  { who: "O Belvo", what: "Os dados do banco que você autorizar, somente para leitura. Ele não movimenta dinheiro." },
  { who: "O Plannu", what: "Só os dados da sua conta, pelo conector que você adicionou. Ele não fala com bancos nem recebe nada do Belvo." },
  { who: "Seu assistente", what: "O que os dois conectores devolverem durante a conversa. É ele quem leva a informação de um lado ao outro." },
];

/** Configurações > Open Finance: how to bring bank transactions in through the person's own AI assistant (Belvo + Plannu connectors). */
export function OpenFinanceView({ mcpUrl }: { mcpUrl: string | null }) {
  return (
    <div className="space-y-5">
      <section className={panelClasses}>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-[20px] leading-7 font-semibold tracking-tight text-ink">Conectar o Open Finance</h2>
          {mcpUrl ? null : <Tag tone="accent">Em breve</Tag>}
        </div>
        <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-muted">
          O Plannu não se conecta aos bancos por conta própria. Em vez disso, você usa o seu assistente de IA: ele lê o banco pelo Belvo e registra no Plannu, com a sua confirmação.
        </p>
        <Diagram />
      </section>

      {mcpUrl ? <Steps mcpUrl={mcpUrl} /> : <Soon />}

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title="O que cada lado enxerga" description="Cada conector só vê o que você liberou" icon={EyeIcon}>
          <dl className="space-y-3">
            {SEES.map(({ who, what }) => (
              <div key={who} className="rounded-2xl bg-surface-muted px-4 py-3.5">
                <dt className="text-[14.5px] font-semibold text-ink">{who}</dt>
                <dd className="mt-0.5 text-[14px] leading-relaxed text-ink-muted">{what}</dd>
              </div>
            ))}
          </dl>
        </Section>
        <Section title="Como desconectar" description="Você pode sair quando quiser" icon={LockIcon}>
          <ol className="list-decimal space-y-2 pl-5 text-[14.5px] leading-relaxed text-ink-muted marker:font-semibold marker:text-ink">
            <li>No seu assistente, abra a lista de conectores e remova o Plannu.</li>
            <li>Remova também o Belvo.</li>
            <li>Para cortar o acesso ao banco na origem, revogue a autorização no Belvo ou no aplicativo do seu banco.</li>
          </ol>
          <p className="mt-4 text-[14px] leading-relaxed text-ink-muted">Os lançamentos que já foram registrados continuam no Plannu até você apagá-los.</p>
        </Section>
      </div>
    </div>
  );
}

/** Bank → assistant → Plannu, drawn with the app's icons. */
function Diagram() {
  const nodes: { icon: IconType; label: string; note: string }[] = [
    { icon: LandmarkIcon, label: "Seu banco", note: "pelo Belvo, só leitura" },
    { icon: MessageTextIcon, label: "Seu assistente", note: "junta as duas pontas" },
    { icon: WalletIcon, label: "Plannu", note: "pelo conector do Plannu" },
  ];
  return (
    <ol aria-label="Como os dados chegam" className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
      {nodes.map(({ icon: Glyph, label, note }, i) => (
        <li key={label} className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3.5">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent-text">
              <Glyph variant="bold" className="size-6" />
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-ink">{label}</span>
              <span className="block text-[13px] text-ink-muted">{note}</span>
            </span>
          </div>
          {i < nodes.length - 1 ? <ArrowRightIcon aria-hidden="true" className="size-5 shrink-0 self-center text-ink-subtle max-sm:rotate-90" /> : null}
        </li>
      ))}
    </ol>
  );
}

function Steps({ mcpUrl }: { mcpUrl: string }) {
  return (
    <section aria-labelledby="open-finance-steps" className={panelClasses}>
      <h2 id="open-finance-steps" className="text-[17px] leading-6 font-semibold tracking-tight text-ink">
        Em três passos
      </h2>
      <ol className="mt-5 space-y-6">
        <Step n={1} title="Adicione o conector do Belvo ao seu assistente">
          <p>O Belvo faz a ponte com o seu banco, somente para leitura. Você autoriza o banco por lá.</p>
          <a href={BELVO_CONNECTOR_URL} target="_blank" rel="noopener noreferrer" className={buttonClasses("soft", "sm", "mt-3")}>
            Abrir o Belvo
            <ArrowUpRightIcon aria-hidden="true" className="size-[18px]" />
            <span className="sr-only"> (abre em nova aba)</span>
          </a>
        </Step>
        <Step n={2} title="Adicione o conector do Plannu">
          <p>No seu assistente, adicione um conector personalizado com este endereço.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <code className="min-w-0 max-w-full flex-1 overflow-x-auto rounded-xl bg-surface-muted px-3.5 py-2.5 font-mono text-[13.5px] whitespace-nowrap text-ink">{mcpUrl}</code>
            <CopyButton value={mcpUrl} label="Copiar endereço" />
          </div>
        </Step>
        <Step n={3} title="Peça para o assistente trazer os lançamentos">
          <p>Copie um dos pedidos abaixo, ou escreva o seu. Confira a lista antes de aceitar o que ele for registrar.</p>
          <ul className="mt-3 space-y-3">
            {PROMPTS.map(({ title, text }) => (
              <li key={title} className="rounded-2xl border border-line p-4">
                <p className="text-[14.5px] font-semibold text-ink">{title}</p>
                <p className="mt-1 text-[14px] leading-relaxed text-ink-muted">{text}</p>
                <div className="mt-3">
                  <CopyButton value={text} label="Copiar pedido" variant="secondary" />
                </div>
              </li>
            ))}
          </ul>
        </Step>
      </ol>
    </section>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-4">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-semibold text-accent-text">
        {n}
      </span>
      <div className={cx("min-w-0 flex-1 text-[14.5px] leading-relaxed text-ink-muted [&_p]:mt-1")}>
        <h3 className="text-[15.5px] font-semibold text-ink">
          <span className="sr-only">Passo {n}: </span>
          {title}
        </h3>
        {children}
      </div>
    </li>
  );
}

function Soon() {
  return (
    <section className={panelClasses}>
      <h2 className="text-[17px] leading-6 font-semibold tracking-tight text-ink">Ainda não está disponível</h2>
      <p className="mt-2 max-w-2xl text-[14.5px] leading-relaxed text-ink-muted">
        O conector do Plannu para o seu assistente ainda não está no ar. Quando estiver, o endereço para copiar e os pedidos prontos aparecem aqui. Enquanto isso, você pode importar o extrato do seu banco em OFX ou CSV.
      </p>
      <Link href="/configuracoes" className={buttonClasses("soft", "md", "mt-4")}>
        Ir para as importações
        <ArrowRightIcon aria-hidden="true" className="size-5" />
      </Link>
    </section>
  );
}
