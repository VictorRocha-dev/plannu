import type { BudgetPart, PartStatus } from "@/domain/budget";
import type { BudgetView } from "@/server/api/budget";

// Invented data for the pieces of the app beside the headline. Money in cents, as in the app.

export const ENTRIES = [
  { id: "salary", name: "Salário", sub: "Conta corrente", icon: "salary", color: "129e3f", cents: 900_000 },
  { id: "rent", name: "Aluguel", sub: "Moradia", icon: "home", color: "5468dc", cents: -265_000 },
  { id: "market", name: "Mercado do Bairro", sub: "Mercado", icon: "cart", color: "e8632c", cents: -18_742 },
  { id: "pharmacy", name: "Farmácia Saúde", sub: "Saúde", icon: "health", color: "c2417f", cents: -6_490 },
  { id: "fuel", name: "Posto Central", sub: "Transporte", icon: "car", color: "2488bd", cents: -21_230 },
] as const;

const PART_DATA = [
  { id: "housing", name: "Moradia", icon: "home", color: "5468dc", limit: 330_000, used: 301_088 },
  { id: "food", name: "Mercado", icon: "cart", color: "e8632c", limit: 160_000, used: 120_982 },
  { id: "transport", name: "Transporte", icon: "car", color: "2488bd", limit: 70_000, used: 47_245 },
  { id: "health", name: "Saúde", icon: "health", color: "c2417f", limit: 50_000, used: 31_778 },
  { id: "leisure", name: "Lazer", icon: "events", color: "b97d0c", limit: 80_000, used: 43_612 },
] as const;

const status = (limit: number, used: number): PartStatus => ({ limit_cents: limit, used_cents: used, pending_cents: 0, left_cents: Math.max(0, limit - used), after_pending_cents: limit - used, over_cents: Math.max(0, used - limit) });

/** The month of the pictures: eight thousand reais split into five parts and what is free. */
export function exampleBudget(): BudgetView {
  const total = 800_000;
  const parts = PART_DATA.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color, kind: "spending" as const, ...status(p.limit, p.used) }));
  const planned = PART_DATA.reduce((sum, p) => sum + p.limit, 0);
  const free = { ...status(total - planned, 30_000), covered_cents: 0 };
  const plan: BudgetPart[] = PART_DATA.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color, kind: "spending", amount_cents: p.limit }));
  const left = parts.reduce((sum, p) => sum + p.left_cents, 0) + free.left_cents;
  return { month: "2026-12", adjusted: false, plan: { total_cents: total, parts: plan }, total_cents: total, parts, free, available_cents: left, available_after_pending_cents: left, unplaced_cents: 0 };
}

export const BILL = {
  card: "Cartão principal",
  due: "Vence em 10/1",
  total: 209_052,
  items: [
    { id: "laptop", name: "Notebook", sub: "3/10", icon: "shopping", color: "5468dc", cents: -38_990 },
    { id: "restaurant", name: "Restaurante Sabor", sub: "Alimentação", icon: "food", color: "e8632c", cents: -12_400 },
    { id: "stream", name: "Streaming", sub: "Assinatura", icon: "subscriptions", color: "8457d1", cents: -3_990 },
    { id: "flight", name: "Passagem aérea", sub: "2/4", icon: "travel", color: "2488bd", cents: -31_025 },
  ],
} as const;
