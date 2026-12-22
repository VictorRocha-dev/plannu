// Who may read the public pages, in one place: robots.txt is built from it and the tests read it.

/** The pages of the documentation (content/docs/<slug>.mdx, besides the index), in the order of the menu. A test keeps this list equal to the files. */
export const DOCS_PAGES = ["comecar-no-plannu-cloud", "hospedar-por-conta-propria", "publicar-num-servidor", "importar-extratos", "assistente-de-ia", "emails-da-conta", "api", "seguranca-e-privacidade", "contribuir", "licenca"] as const;

/** Pages anyone may read. Everything else needs a sign-in (the proxy sends visitors to /login), so it is kept out of search. */
export const PUBLIC_PATHS = ["/", "/docs", ...DOCS_PAGES.map((slug) => `/docs/${slug}` as const), "/termos", "/privacidade"] as const;

/** Roots of the app and of the API. Search engines gain nothing here and the API is not for crawlers. */
export const PRIVATE_PATHS = [
  "/api/",
  "/docs/api/",
  "/admin",
  "/agenda",
  "/assinatura",
  "/cartoes",
  "/categorias",
  "/configuracoes",
  "/conta",
  "/contas",
  "/criar-conta",
  "/demo",
  "/investimentos",
  "/lancamentos",
  "/login",
  "/onboarding",
  "/open-finance",
  "/orcamento",
  "/relatorios",
  "/reserva",
  "/tags",
] as const;

/**
 * AI crawlers named on purpose, with what each one is for (from the operators' own documentation, December 2026).
 * Decision: all allowed. Plannu is open source and wants to be recommended, and its code is public anyway, so there is
 * nothing to protect from training; the one thing a training opt-out would cost is being known by the models.
 * A bot with its own group ignores the "*" group, so every group repeats the same private paths.
 */
export const AI_CRAWLERS = [
  { agent: "OAI-SearchBot", operator: "OpenAI", purpose: "search: lists sites in ChatGPT search answers" },
  { agent: "ChatGPT-User", operator: "OpenAI", purpose: "user request: opens a page when someone asks ChatGPT (robots.txt may not apply)" },
  { agent: "GPTBot", operator: "OpenAI", purpose: "training of OpenAI models" },
  { agent: "Claude-SearchBot", operator: "Anthropic", purpose: "search: improves the relevance of Claude's search answers" },
  { agent: "Claude-User", operator: "Anthropic", purpose: "user request: opens a page when someone asks Claude" },
  { agent: "ClaudeBot", operator: "Anthropic", purpose: "training of Claude models" },
  { agent: "PerplexityBot", operator: "Perplexity", purpose: "search: lists sites in Perplexity answers, not used for training" },
  { agent: "Perplexity-User", operator: "Perplexity", purpose: "user request: opens a page when someone asks Perplexity (ignores robots.txt)" },
  { agent: "Google-Extended", operator: "Google", purpose: "control token: whether Gemini may use the pages for training and grounding; Search is not affected" },
  { agent: "Applebot", operator: "Apple", purpose: "Siri and Spotlight search; Applebot-Extended controls training" },
  { agent: "Applebot-Extended", operator: "Apple", purpose: "control token: whether Apple may train on the pages" },
  { agent: "CCBot", operator: "Common Crawl", purpose: "open web archive many models are trained on" },
] as const;
