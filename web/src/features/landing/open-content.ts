// The words of the open source section: three columns under a two-line title. Every chip of "Seguro por padrão" is a fact of
// the code (see test/community.test.ts for where each one lives).

export const OPEN = {
  title: { first: "Seguro por padrão.", second: "Aberto por inteiro." },
  secure: {
    title: "Seguro por padrão",
    text: "Os dados de cada conta ficam isolados no banco e o acesso não usa senha. O número do seu cartão não fica com a gente, e você leva tudo embora quando quiser.",
    link: "Ler a política de privacidade",
    chips: ["Cada conta isolada no banco", "Login sem senha", "Cartão não guardado", "Sem anúncios", "Exporte tudo quando quiser"],
  },
  code: {
    title: "Código aberto",
    pill: "plannu",
    alt: "Quadradinhos como os do gráfico de contribuições do GitHub, com o desenho do Yel em laranja.",
    link: "Ver o código no GitHub",
  },
  public: {
    title: "Feito em público",
    text: "Achou um erro, tem uma ideia ou sabe corrigir algo? Tudo começa em uma issue, aberta a qualquer pessoa. Não há bastidores: o que o Plannu vira se decide no repositório.",
    pill: "Como contribuir",
    link: "Abrir uma issue",
    soon: "Contribuição em breve",
    soonHint: "O repositório ainda é privado. Os links para contribuir aparecem aqui quando o código for aberto.",
  },
} as const;

const trim = (url: string) => url.replace(/\/+$/, "");

/** Where each way of helping lives, once the repository is public. */
export const contributeLinks = (source: string | null) => (source ? { guide: `${trim(source)}/blob/HEAD/CONTRIBUTING.md`, issues: `${trim(source)}/issues` } : null);
