import { PLANS } from "@/features/billing/pricing";
import { formatBRL } from "@/domain/money";
import type { Shot } from "./tour-camera";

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
  openSource: "Ver o código no GitHub",
  soon: "Código no GitHub em breve",
  screenAlt: "Visão geral do Plannu com dados de exemplo: receitas e despesas do mês, saldo de cada conta e faturas dos cartões.",
  bleed: {
    title: "Veja para onde vai o seu dinheiro.",
    lead: "Contas, cartões, orçamento, reserva e investimentos em um app de código aberto. Use no nosso servidor ou instale no seu.",
  },
  stage: {
    title: "Todo o seu dinheiro em um só lugar.",
    lead: "Do salário à fatura do cartão, no computador e no celular. Um app de código aberto, no nosso servidor ou no seu.",
  },
  type: {
    title: "Ainda dá para gastar",
    lead: "O Plannu divide o seu mês em partes e mostra o que sobra em cada uma. É de código aberto: use no nosso servidor ou instale no seu.",
    /** A budget of example, in cents: the one of the pictures, so the page tells one story. `phrase` ends the headline. */
    parts: [
      { id: "housing", name: "Moradia", phrase: "com moradia", icon: "home", color: "5468dc", limit: 330_000, used: 301_088 },
      { id: "food", name: "Mercado", phrase: "no mercado", icon: "cart", color: "e8632c", limit: 160_000, used: 120_982 },
      { id: "transport", name: "Transporte", phrase: "com transporte", icon: "car", color: "2488bd", limit: 70_000, used: 47_245 },
      { id: "health", name: "Saúde", phrase: "com saúde", icon: "health", color: "c2417f", limit: 50_000, used: 31_778 },
      { id: "leisure", name: "Lazer", phrase: "com lazer", icon: "events", color: "b97d0c", limit: 80_000, used: 43_612 },
    ],
  },
} as const;

export type Chapter = {
  id: "budget" | "reserve" | "bill" | "investments";
  title: string;
  text: string;
  alt: string;
  /** Where the camera arrives and where it moves next, in the pixels of the app's window (1440 by 900, see tour-camera.ts). */
  shots: readonly [Shot, Shot];
  /** Where the phone picture (390 wide) starts, in its pixels: past the top bar of the app. */
  phoneTop: number;
};

/** The tour inside the real screens. */
export const TOUR: { title: string; lead: string; chapters: readonly Chapter[] } = {
  title: "O mês inteiro, parte por parte.",
  lead: "Tudo o que você vê aqui é o próprio app, com uma conta de exemplo.",
  chapters: [
    {
      id: "budget",
      title: "Quanto ainda dá para gastar",
      text: "Divida a renda em partes, como moradia, mercado e lazer. Cada compra desconta da parte certa, e o que passou aparece na hora.",
      alt: "Tela de orçamento: cada parte do mês com o quanto foi usado e o quanto está livre.",
      shots: [
        { x: 272, y: 360, w: 772 },
        { x: 652, y: 360, w: 772 },
      ],
      phoneTop: 76,
    },
    {
      id: "reserve",
      title: "A reserva, etapa por etapa",
      text: "Escolha a meta e quanto guardar por mês. O Plannu mostra as etapas, o rendimento e quando você chega lá.",
      alt: "Tela da reserva de emergência: valor guardado, etapas até a meta e a evolução mês a mês.",
      shots: [
        { x: 524, y: 92, w: 896 },
        { x: 716, y: 456, w: 710 },
      ],
      phoneTop: 318,
    },
    {
      id: "bill",
      title: "A fatura antes de ela fechar",
      text: "Compras, parcelas e assinaturas já na fatura certa, com o dia em que ela fecha e o dia em que vence.",
      alt: "Tela da fatura de um cartão: total, fechamento, vencimento e a lista de compras com parcelas.",
      shots: [
        { x: 290, y: 36, w: 1130 },
        { x: 290, y: 110, w: 1130 },
      ],
      phoneTop: 76,
    },
    {
      id: "investments",
      title: "A carteira inteira à vista",
      text: "Renda fixa, fundos, ações e cripto no mesmo lugar. Veja quanto aplicou, quanto vale hoje e como evoluiu.",
      alt: "Tela de investimentos: total investido, rendimento desde a compra e o gráfico de evolução.",
      shots: [
        { x: 272, y: 160, w: 800 },
        { x: 272, y: 366, w: 676 },
      ],
      phoneTop: 218,
    },
  ],
};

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
  cloud: {
    name: "Plannu Cloud",
    text: "No nosso servidor. A gente cuida de tudo e você só usa.",
    cta: "Assinar o Plannu Cloud",
    included: { title: "O que está incluído", items: INCLUDED },
    more: { title: "O que o valor paga", items: ["O servidor e o banco de dados que guardam as suas contas", "O envio dos e-mails de acesso", "A manutenção e a evolução do app"] },
    note: "Pix, boleto ou cartão, sem fidelidade: cancele quando quiser. Se você pedir em até uma semana depois do pagamento, devolvemos o valor integral.",
  },
  self: {
    name: "No seu servidor",
    text: "Você instala e cuida. Os dados ficam com você.",
    price: "Grátis",
    cta: "Acessar o código-fonte",
    under: "Sem assinatura e sem limite de tempo.",
    included: { title: "O que está incluído", items: INCLUDED },
    more: { title: "O que você precisa", items: ["Um servidor que rode Docker", "Postgres, Keycloak, a API e o site, todos descritos no repositório", "Familiaridade para instalar, atualizar e fazer cópias"] },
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
  title: "Entre e mexa.",
  lead: "A demo é o app de verdade, com uma conta de exemplo. Não pede cadastro e nada do que você faz fica salvo.",
  soon: "A demo é o app de verdade, com uma conta de exemplo e sem cadastro. Ela entra no ar em breve.",
  cta: "Abrir a demo",
  alt: "Tela de lançamentos do Plannu com dados de exemplo: cada compra e cada conta com sua categoria.",
} as const;

export const HOST = {
  title: "No seu servidor, em quatro passos.",
  lead: "Banco de dados, login, API e site. Tudo está no repositório.",
  address: "localhost:5175",
  after: "Depois é só abrir o navegador.",
  alt: "Os relatórios do Plannu abertos no navegador, com dados de exemplo.",
} as const;

export type HostStep = { title: string; text: string; commands: string[]; output: string[] };

/**
 * The four steps, with the commands the README has today (Postgres and Keycloak in Docker, the API with Maven, the site with
 * npm). `cloneUrl` is the repository address once it is public.
 */
export function hostSteps(cloneUrl: string | null): HostStep[] {
  return [
    { title: "Baixe o código", text: "Clone o repositório.", commands: [`git clone ${cloneUrl ?? "<endereço do repositório>"}`, "cd plannu/infra"], output: [] },
    { title: "Configure", text: "Copie os exemplos e preencha as senhas.", commands: ["cp .env.example .env", "cp ../web/.env.example ../web/.env.local"], output: [] },
    { title: "Suba os serviços", text: "Banco e login no Docker, depois a API.", commands: ["docker compose up -d", "cd ../api && ./mvnw spring-boot:run &"], output: ["postgres   pronto", "keycloak   pronto"] },
    { title: "Abra o app", text: "Instale o site e abra no navegador.", commands: ["cd ../web && npm install", "npm run dev"], output: ["Plannu em http://localhost:5175"] },
  ];
}

export const COMMUNITY = {
  title: "Código aberto, de verdade.",
  licence: [
    "O Plannu usa a licença AGPL-3.0: qualquer pessoa pode usar, estudar, mudar e hospedar, de graça.",
    "Quem oferece uma versão modificada a outras pessoas, inclusive como serviço na internet, publica o código dessa versão. Para uso próprio, não há nada a publicar.",
  ],
  made: "Criado por Victor Rocha, da Yelvo. A API é em Java com Spring, o site em Next.js e os dados ficam em um Postgres.",
  ways: [
    { title: "Achou um erro?", text: "Conte o que aconteceu, com o passo a passo para repetir." },
    { title: "Tem uma ideia?", text: "Explique o problema que ela resolve. A conversa começa por aí." },
    { title: "Sabe programar?", text: "Escolha um problema aberto e envie a sua correção." },
  ],
} as const;

export const FAQ = {
  title: "Perguntas frequentes",
  lead: "O que costumam querer saber antes de começar.",
  items: [
    { q: "O Plannu é gratuito e de código aberto?", a: `Sim. O código usa a licença AGPL-3.0, e hospedar o Plannu no seu próprio servidor é grátis. Quem prefere não cuidar de servidor assina o Plannu Cloud por ${CLOUD_PRICE} por mês ou ${CLOUD_YEAR} por ano.` },
    { q: "Preciso saber programar?", a: "Para usar o Plannu Cloud, não. Para hospedar por conta própria, ajuda ter familiaridade com Docker e com o terminal." },
    { q: "Funciona no lugar de uma planilha?", a: "Funciona. Lançamentos, parcelas, faturas de cartão e relatórios já vêm prontos, e dá para importar o extrato do banco em OFX ou CSV em vez de digitar linha por linha." },
    { q: "Funciona no celular?", a: "Funciona, direto no navegador. Você também pode adicionar o Plannu à tela inicial do celular e abrir como um app." },
    { q: "O Plannu conecta com o meu banco?", a: "Não sozinho. Você pode importar extratos OFX ou CSV e as notas da B3. O Open Finance funciona por um assistente de IA: você conecta a ele o Belvo, somente leitura, e o Plannu, e pede para trazer os lançamentos." },
    { q: "Dá para conhecer antes de assinar?", a: "A demo mostra o app com uma conta de exemplo, sem cadastro, e ainda não está no ar: ela entra em breve. Enquanto isso, hospedar no seu servidor é grátis e deixa você testar com os seus próprios dados." },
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
  title: "Comece pelo mês que está aberto.",
  text: "Escolha o nosso servidor ou o seu. O app é o mesmo.",
} as const;

export const SOURCE_SOON = "Código em breve";
export const DEMO_SOON = "Demo em breve";
export const SOURCE_SOON_HINT = "O repositório ainda é privado. O link aparece aqui quando o código for aberto.";
export const DEMO_SOON_HINT = "A demo ainda não está no ar. O link aparece aqui quando ela estiver.";
