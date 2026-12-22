// What the map of the landing page says: the seven parts of the app, one sentence and three true facts about each. Pure data.

export const ISLAND_IDS = ["contas", "cartoes", "orcamento", "reserva", "investimentos", "agenda", "relatorios"] as const;
export type IslandId = (typeof ISLAND_IDS)[number];

export type Island = { id: IslandId; name: string; text: string; facts: readonly [string, string, string] };

export const ISLANDS: readonly Island[] = [
  {
    id: "contas",
    name: "Contas",
    text: "Cada conta com o seu saldo e o total de tudo somado.",
    facts: ["Conta corrente, poupança, carteira e cofrinho", "Transferências entre as suas contas", "Extrato do banco importado em OFX ou CSV"],
  },
  {
    id: "cartoes",
    name: "Cartões",
    text: "Faturas mês a mês, com o dia em que fecham e vencem.",
    facts: ["Limite disponível e fatura atual de cada cartão", "Parcelas já nas faturas dos meses certos", "Pague a fatura a partir de uma das suas contas"],
  },
  {
    id: "orcamento",
    name: "Orçamento",
    text: "A renda do mês dividida em partes, com o que ainda sobra em cada uma.",
    facts: ["Partes como moradia, mercado e lazer", "Cada despesa conta na parte que você escolher", "O que nenhuma parte cobre fica em Livre"],
  },
  {
    id: "reserva",
    name: "Reserva",
    text: "Uma reserva de emergência, guardada um pouco por mês.",
    facts: ["Meta, valor por mês e prazo no mesmo plano", "Etapas pelo caminho até a meta", "Rendimento estimado e a data de chegada"],
  },
  {
    id: "investimentos",
    name: "Investimentos",
    text: "A carteira inteira num lugar só.",
    facts: ["Renda fixa, fundos, ações e cripto", "Notas de corretagem da B3 importadas", "Quanto você aplicou e quanto vale hoje"],
  },
  {
    id: "agenda",
    name: "Agenda",
    text: "O calendário das contas e dos compromissos.",
    facts: ["Contas a pagar e receitas previstas do mês", "Marque como paga ou recebida na própria agenda", "Compromissos escritos em uma linha, como “Dentista sexta 14h”"],
  },
  {
    id: "relatorios",
    name: "Relatórios",
    text: "O mês e os meses anteriores, lado a lado.",
    facts: ["Entradas e saídas mês a mês", "Comparação entre meses", "Exportação para planilha ou PDF"],
  },
];

export const MAP_COPY = {
  title: "Tudo o que o Plannu acompanha, num lugar só",
  hint: "Escolha uma ilha ou um botão para ver o que cada parte faz.",
  chips: "Partes do Plannu",
  pause: "Pausar a troca automática",
  resume: "Retomar a troca automática",
  /** The three panels on the slab: example values only. */
  panels: { balance: { label: "Saldo do mês", value: "+R$ 1.724" }, wealth: { label: "Patrimônio", value: "R$ 48.310" }, spending: { label: "Gastos", value: "79% usado" } },
} as const;

/** How long an island is shown before the next one, while nobody has chosen. */
export const CYCLE_MS = 5000;

/** The island that follows `id`, and back to the first after the last. */
export function nextIsland(id: IslandId): IslandId {
  return ISLAND_IDS[(ISLAND_IDS.indexOf(id) + 1) % ISLAND_IDS.length];
}
