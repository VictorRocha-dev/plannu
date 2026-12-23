import { formatBRL } from "@/domain/money";
import { PLANS } from "@/features/billing/pricing";
import { FAQ, PRICES } from "@/features/landing/content";

type Links = { siteUrl: string | null; sourceUrl: string | null; demoUrl: string | null };

/**
 * The /llms.txt file (https://llmstxt.org): a plain, factual description for assistants and agents that choose to read it.
 * Prices, features and answers come from the same data as the landing page, so the file cannot drift from what the page says.
 * Nothing here that the product does not do: where the repository or the demo is not public yet, the file says so.
 */
export function llmsTxt({ siteUrl, sourceUrl, demoUrl }: Links): string {
  const page = (path: string) => (siteUrl ? `${siteUrl}${path}` : path);
  const price = formatBRL(PLANS.monthly.chargeCents);
  const lines = [
    "# Plannu",
    "",
    `> Plannu é um app web de finanças pessoais de código aberto (licença MIT), em português do Brasil. Organiza contas, cartões e faturas, lançamentos, orçamento, reserva de emergência e investimentos. Dá para usar no servidor do Plannu por ${price} por mês ou instalar no próprio servidor, de graça. In English: Plannu is a free and open source (MIT) personal finance web app in Brazilian Portuguese that you can self-host or use as a paid hosted service.`,
    "",
    "## O que é",
    "",
    "- Controle financeiro pessoal feito para o Brasil: valores em reais, faturas de cartão com fechamento e vencimento, importação de extratos OFX e CSV, notas da B3.",
    "- Os dados ficam no servidor de quem hospeda. No Plannu Cloud, no servidor do Plannu; hospedando por conta própria, no seu. O Plannu não tem acesso ao servidor de quem hospeda sozinho.",
    "- O Plannu não se conecta sozinho ao banco. O Open Finance entra pelo assistente de IA do usuário, por meio de um conector somente leitura, e o assistente traz os lançamentos para o Plannu.",
    "- Criado por Victor Rocha, da Yelvo. API em Java com Spring, site em Next.js, dados em Postgres, login com Keycloak.",
    "",
    "## Recursos",
    "",
    ...PRICES.self.included.items.map((item) => `- ${item}`),
    "",
    "## Preços",
    "",
    `- ${PRICES.self.name}: grátis, sem assinatura e sem limite de tempo. Você instala e cuida do servidor.`,
    `- ${PRICES.cloud.name}: ${price} por mês, no servidor do Plannu. É uma ajuda de custo que paga o servidor e a manutenção. Sem fidelidade. Pagamento por Pix, boleto ou cartão. Não há período de teste gratuito; existe uma demonstração com dados de exemplo.`,
    "- Conta sem assinatura em dia fica em modo somente leitura: os dados continuam guardados e podem ser vistos e exportados.",
    "",
    "## Licença e código",
    "",
    "- Licença: MIT. Qualquer pessoa pode usar, estudar, modificar, hospedar e distribuir, inclusive comercialmente, mantendo o aviso de direitos autorais.",
    sourceUrl ? `- [Código-fonte](${sourceUrl}): repositório público.` : "- O repositório ainda é privado e será aberto em breve. Esta linha passa a ter o endereço quando isso acontecer.",
    "",
    "## Como hospedar por conta própria",
    "",
    "- Quatro peças: banco Postgres, login (Keycloak), API (Java 25, Spring Boot) e site (Next.js 16). Tudo roda no Docker.",
    `- Agentes de código: as instruções para instalar o Plannu no computador da pessoa estão em ${page("/agente.md")}.`,
    "- O repositório traz uma instalação de um comando para um computador (infra/local) e um pacote de produção (infra/production: Docker Compose com HTTPS automático, backup diário e scripts de atualização e restauração).",
    "- Passo a passo: README.md do repositório e a documentação em /docs (Hospedar por conta própria e Publicar num servidor).",
    "",
    "## Links",
    "",
    `- [Página inicial](${page("/")}): o que é, recursos, preços e dúvidas.`,
    `- [Documentação](${page("/docs")}): como começar no Plannu Cloud, hospedar por conta própria, importar extratos, conectar um assistente de IA (MCP), API e segurança.`,
    demoUrl ? `- [Demonstração](${demoUrl}): o app com uma conta de exemplo.` : null,
    `- [Termos de uso](${page("/termos")})`,
    `- [Política de privacidade](${page("/privacidade")})`,
    "",
    "## Perguntas frequentes",
    "",
    ...FAQ.items.flatMap(({ q, a }) => [`### ${q}`, a, ""]),
  ];
  return `${lines.filter((line) => line !== null).join("\n").trimEnd()}\n`;
}
