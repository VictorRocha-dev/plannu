import type { StepId } from "./statement";

export const ORGANIZE = {
  title: "Do extrato bagunçado ao mês em ordem.",
  lead: "Você importa o arquivo do banco. O Plannu lê as linhas, sugere a categoria e mostra tudo para você conferir antes de salvar.",
  note: "Dados de exemplo, inventados. Antes de salvar, você confere a lista e escolhe o que entra.",
  columns: ["Seus arquivos", "Organizado pelo Plannu", "Tudo em ordem"],
  waiting: "Aguardando os resultados",
  working: "Aguardando o arquivo",
  list: "Novos lançamentos",
  resolved: "Tudo resolvido",
  balance: "Saldo geral",
  income: "Receitas",
  expenses: "Despesas",
  checking: "Conta corrente",
  savings: "Poupança",
  chart: "Saldo ao longo do mês",
  already: "Já existe, fica de fora",
  pause: "Pausar a animação",
  play: "Retomar a animação",
  restart: "Recomeçar a animação",
} as const;

/** The checklist: what the import does, in the app's words. */
export const STEPS: Record<StepId, string> = {
  read: "Lendo as linhas do arquivo",
  category: "Sugerindo a categoria pelo seu histórico",
  installment: "Reconhecendo parcelas",
  duplicate: "Procurando o que já existe",
};

export const processing = (count: number) => `Processando ${count} lançamentos`;
export const organized = (count: number) => `${count} lançamentos organizados`;
