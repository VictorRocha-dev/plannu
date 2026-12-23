import { PLANS } from "@/features/billing/pricing";
import { formatBRL } from "@/domain/money";

// Everything the landing page says, in one place: copy, the self-hosting guide and the two plans. Pure data, no JSX.
// Rules for the text: concrete, short, one idea per section, no invented numbers, quotes or logos, no dash as punctuation.

/** What the hosted plan costs per month, from the same source as the subscription page. */
export const CLOUD_PRICE = formatBRL(PLANS.monthly.chargeCents);
export const CLOUD_YEAR = formatBRL(PLANS.yearly.chargeCents);

export const SECTION_IDS = { features: "recursos", organize: "organizar", month: "mes", demo: "demo", prices: "precos", host: "hospedar", community: "codigo-aberto", faq: "duvidas" } as const;

export const NAV = [
  { href: `#${SECTION_IDS.features}`, label: "Recursos" },
  { href: `#${SECTION_IDS.demo}`, label: "Demo" },
  { href: `#${SECTION_IDS.prices}`, label: "Preços" },
  { href: `#${SECTION_IDS.host}`, label: "Hospedar" },
] as const;

/** The main button of the page (header, hero and closing): it leads to the two ways of using Plannu. */
export const MAIN_CTA = "Escolher como usar";

export const HERO = {
  title: "Organize suas finanças de graça, no seu servidor.",
  lead: `Contas, cartões, orçamento e investimentos num app de código aberto. Se preferir não instalar nada, use o nosso servidor por ${CLOUD_PRICE} por mês.`,
  demo: "Ver demo ao vivo",
  /** The pieces floating beside the headline: the app's own cards, with invented data. */
  pieces: { transactions: "Lançamentos", budget: "Orçamento do mês", bill: "Fatura do cartão", donut: "Resta no orçamento" },
} as const;

const INCLUDED = [
  "Contas, cartões e faturas",
  "Lançamentos, parcelas e contas fixas",
  "Orçamento por partes da renda",
  "Reserva de emergência com rendimento",
  "Investimentos e carteira",
  "Importação de extratos e notas da B3",
  "Relatórios, agenda e exportação",
] as const;

export const PRICES = {
  title: "Dois jeitos de usar. O mesmo app.",
  lead: "A única diferença é quem cuida do servidor.",
  /** Said once, for the two cards. */
  both: "Nos dois, o app inteiro",
  cloud: {
    name: "Plannu Cloud",
    text: "No nosso servidor. A gente cuida de tudo e você só usa.",
    /** Before the logo of Yelvo. */
    by: "Mantido pela",
    cta: "Assinar o Plannu Cloud",
    included: { items: INCLUDED },
    points: ["Servidor e banco por nossa conta", "Manutenção e evolução do app", "Envio dos e-mails de acesso", "Pix, boleto ou cartão, sem fidelidade"],
    note: "Se você pedir em até uma semana depois do pagamento, devolvemos o valor integral.",
  },
  self: {
    name: "No seu servidor",
    text: "Você instala e cuida. Os dados ficam com você.",
    price: "Grátis",
    cta: "Acessar o código-fonte",
    under: "Sem assinatura e sem limite de tempo.",
    included: { items: INCLUDED },
    points: ["Uma máquina que rode Docker", "Familiaridade com o terminal", "Banco, login, API e site no repositório", "Atualizações e cópias por sua conta"],
    note: "Quem hospeda responde pelos dados e pela segurança do servidor. Nós não temos acesso a ele.",
  },
} as const;

export const ORGANIZE = {
  title: "Do extrato bagunçado ao mês em ordem.",
  lead: "Importe o arquivo do seu banco. O Plannu lê as linhas, sugere a categoria e deixa tudo pronto para você conferir.",
  before: "O extrato do banco",
  after: "Lançamentos no Plannu",
} as const;

export const MONTH = {
  title: "Um mês inteiro no Plannu.",
  lead: "O salário entra, as contas saem, e cada parte do mês se atualiza sozinha.",
} as const;

export const DEMO = {
  eyebrow: "Demo ao vivo",
  title: "Explore uma conta de verdade",
  lead: "A demo abre uma conta completa, com dados de exemplo. Sem cadastro.",
  soon: "A demo é uma conta completa, com dados de exemplo e sem cadastro. Ela entra no ar em breve.",
  cta: "Abrir demo ao vivo",
  pill: "Sem cadastro · dados de exemplo",
  soonPill: "Entra no ar em breve",
  address: "Visão geral · conta de exemplo",
  about: "Tela de visão geral do Plannu, aberta numa conta de exemplo. Abre a demo ao vivo.",
} as const;

/** Where the instructions for coding agents are published (web/public/agente.md). */
export const agentGuideUrl = (siteUrl: string | null) => `${siteUrl ?? "https://plannu.com.br"}/agente.md`;
export const agentPrompt = (siteUrl: string | null) => `Busque ${agentGuideUrl(siteUrl)} e siga as instruções para instalar o Plannu no meu computador.`;

export const HOST = {
  title: "Instale com o seu agente.",
  lead: "Copie o pedido e cole no assistente de código que você já usa. Ele baixa, configura e sobe o Plannu no seu computador. Só precisa do Docker.",
  copy: "Copiar pedido",
  byHand: "Prefere fazer à mão? São dois comandos.",
  address: "localhost:5175",
  after: "No fim, é só abrir o navegador.",
  alt: "Os relatórios do Plannu abertos no navegador, com dados de exemplo.",
} as const;

/** What stands between a copy on one computer and a server on the internet, in order (docs/deploy.md and infra/production). */
export const DEPLOY = {
  title: "Da sua máquina para o seu servidor.",
  lead: "Quer abrir na internet, com o seu domínio? Peça ao mesmo agente. O repositório traz um pacote que sobe tudo com HTTPS e backup diário, e estes cinco pontos ficam com você.",
  steps: [
    { id: "machine", title: "Um servidor com Docker", text: "Um VPS com Ubuntu e 4 GB de memória serve. Banco, login, API e site rodam no Docker." },
    { id: "address", title: "Domínio", text: "Três endereços apontados para o servidor: site, login e API. O certificado HTTPS sai sozinho." },
    { id: "login", title: "Envio de e-mail", text: "Um SMTP de verdade, com o seu domínio: o link de acesso chega por e-mail." },
    { id: "secrets", title: "Senhas guardadas", text: "Um script sorteia as senhas internas. Guarde uma cópia deste arquivo fora do servidor:", code: "infra/production/.env" },
    { id: "backup", title: "Cópia fora do servidor", text: "O backup é diário, mas fica na mesma máquina. Leve uma cópia para outro lugar toda semana." },
  ],
} as const;

/** `prompt` is what the person pastes, `command` what the agent runs. */
export type HostLine = { kind: "prompt" | "command" | "output"; text: string };
export type HostStep = { title: string; text: string; lines: HostLine[] };

/** From the request to the open app, with the same commands of web/public/agente.md. `cloneUrl` is the repository once it is public. */
export function hostSteps({ siteUrl, cloneUrl }: { siteUrl: string | null; cloneUrl: string | null }): HostStep[] {
  return [
    { title: "Cole o pedido", text: "No Claude Code, Codex, Cursor ou outro.", lines: [{ kind: "prompt", text: agentPrompt(siteUrl) }] },
    { title: "O agente prepara", text: "Confere o Docker e baixa o código.", lines: [{ kind: "command", text: "docker info" }, { kind: "output", text: "Docker ligado" }, { kind: "command", text: `git clone ${cloneUrl ?? "<endereço do repositório>"}` }] },
    { title: "Ele sobe tudo", text: "Sorteia as senhas e liga banco, login, API e site.", lines: [{ kind: "command", text: "bash plannu/infra/local/start.sh" }, { kind: "output", text: "Senhas sorteadas" }, { kind: "output", text: "Banco, login, API e site no ar" }] },
    { title: "Você entra", text: "Abra o endereço e crie a sua conta.", lines: [{ kind: "output", text: "Plannu em http://localhost:5175" }] },
  ];
}

export const COMMUNITY = {
  licence: [
    "O Plannu usa a licença MIT: qualquer pessoa pode usar, estudar, mudar e hospedar, de graça.",
    "Quem distribui uma cópia só precisa manter o aviso de direitos autorais e o texto da licença.",
  ],
  made: "Criado por Victor Rocha, da Yelvo, e aberto a quem quiser ajudar.",
} as const;

export const FAQ = {
  title: "Perguntas frequentes",
  lead: "O que costumam querer saber antes de começar.",
  items: [
    { q: "O Plannu é gratuito e de código aberto?", a: `Sim. O código usa a licença MIT, e hospedar o Plannu no seu próprio servidor é grátis. Quem prefere não cuidar de servidor assina o Plannu Cloud por ${CLOUD_PRICE} por mês ou ${CLOUD_YEAR} por ano.` },
    { q: "Preciso saber programar?", a: "Para usar o Plannu Cloud, não. Para hospedar por conta própria, ajuda ter familiaridade com Docker e com o terminal." },
    { q: "Funciona no lugar de uma planilha?", a: "Funciona. Lançamentos, parcelas, faturas de cartão e relatórios já vêm prontos, e dá para importar o extrato do banco em OFX ou CSV em vez de digitar linha por linha." },
    { q: "Funciona no celular?", a: "Funciona, direto no navegador. Você também pode adicionar o Plannu à tela inicial do celular e abrir como um app." },
    { q: "O Plannu conecta com o meu banco?", a: "Não sozinho. Você pode importar extratos OFX ou CSV e as notas da B3. O Open Finance funciona por um assistente de IA: você conecta a ele o Belvo, somente leitura, e o Plannu, e pede para trazer os lançamentos." },
    { q: "Dá para conhecer antes de assinar?", a: "Dá. Na seção Demo desta página, o Plannu abre com uma conta de exemplo, sem cadastro. Se o botão ainda disser \"Demo em breve\", ela não está no ar: nesse caso, hospedar no seu servidor é grátis e deixa você testar com os seus próprios dados." },
    { q: "Quem vê os meus dados?", a: "No seu servidor, só quem tem acesso a ele. No Plannu Cloud eles ficam no nosso servidor, e a Política de privacidade explica o que guardamos e por quê." },
    { q: "Posso cancelar quando quiser?", a: "Sim, a qualquer momento e sem multa. Você continua usando até o fim do período já pago e não há nova cobrança." },
    { q: "O que acontece com os meus dados se eu parar de pagar?", a: "Eles continuam guardados. A conta fica em modo somente leitura: você vê e exporta tudo, mas não edita. Para voltar a editar, é só assinar de novo." },
    { q: "Posso exportar ou apagar meus dados?", a: "Pode, as duas coisas. A exportação sai pelo próprio app. Ao pedir a exclusão da conta, você ainda tem uma semana para voltar atrás antes de os dados serem apagados." },
    { q: "Tem reembolso?", a: "Tem. Se você pedir em até uma semana depois do pagamento, devolvemos o valor integral. O contato está nos Termos de uso." },
    { q: "Quais são as formas de pagamento?", a: "Pix, boleto ou cartão de crédito. O pagamento é processado pelo Asaas, nosso parceiro de cobrança, e não guardamos o número do seu cartão." },
    { q: "Dá para contribuir sem programar?", a: "Dá. Relatar um erro, sugerir uma ideia ou apontar um texto confuso já ajuda." },
  ],
} as const;

export const CLOSING = {
  title: "Saiba quanto ainda dá para gastar este mês.",
  text: `Grátis no seu servidor ou ${CLOUD_PRICE} por mês no nosso.`,
} as const;

export const SOURCE_SOON = "Código em breve";
export const DEMO_SOON = "Demo em breve";
export const SOURCE_SOON_HINT = "O repositório ainda é privado. O link aparece aqui quando o código for aberto.";
export const DEMO_SOON_HINT = "A demo ainda não está no ar. O link aparece aqui quando ela estiver.";
