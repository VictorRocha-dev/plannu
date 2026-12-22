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
  opening: "Abrindo a demo…",
  pill: "Sem cadastro · dados de exemplo",
  soonPill: "Entra no ar em breve",
  address: "Visão geral · conta de exemplo",
  about: "Tela de visão geral do Plannu, aberta numa conta de exemplo. Abre a demo ao vivo.",
} as const;

export const HOST = {
  title: "Na sua máquina, em quatro passos.",
  lead: "Banco de dados, login, API e site. Tudo está no repositório.",
  address: "localhost:5175",
  after: "Depois é só abrir o navegador.",
  alt: "Os relatórios do Plannu abertos no navegador, com dados de exemplo.",
} as const;

/**
 * What stands between the four steps and a server on the internet, in order. Only what the repository has today: there is no
 * production compose file, so nothing here promises one (see "Hospedar por conta própria" in the README).
 */
export const DEPLOY = {
  title: "Da sua máquina para o seu servidor.",
  lead: "Os quatro passos sobem o Plannu no seu computador. Para abrir o seu endereço na internet, faltam cinco cuidados. Um pacote que faz tudo com um comando ainda está em preparação.",
  steps: [
    { id: "machine", title: "Uma máquina com Docker", text: "Pode ser um VPS ou um computador em casa. O Postgres e o Keycloak rodam no Docker. A API usa Java 25, e o site, Node 24." },
    { id: "address", title: "Domínio e HTTPS", text: "Um proxy reverso recebe as visitas e cuida do certificado. Só ele fica aberto na internet." },
    { id: "login", title: "Login e e-mail", text: "Keycloak em modo de produção, com o seu domínio, e um SMTP de verdade: o link de acesso chega por e-mail." },
    { id: "secrets", title: "Segredos de produção", text: "Senhas novas nos arquivos .env, fora do Git. Desligue também a cobrança:", code: "PLANNU_BILLING_ENABLED=false" },
    { id: "backup", title: "Cópia do Postgres", text: "Todo dia, guardada fora da máquina. De vez em quando, restaure uma para ter certeza de que funciona." },
  ],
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
  licence: [
    "O Plannu usa a licença AGPL-3.0: qualquer pessoa pode usar, estudar, mudar e hospedar, de graça.",
    "Quem oferece uma versão modificada a outras pessoas, inclusive como serviço na internet, publica o código dessa versão. Para uso próprio, não há nada a publicar.",
  ],
  made: "Criado por Victor Rocha, da Yelvo, e aberto a quem quiser ajudar.",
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
