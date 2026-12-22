// Budget: an amount for the month split into parts. Each expense counts in the part the user picks for it; what no part takes is "Livre".

export type PartKind = "spending" | "saving";

export type BudgetPart = {
  id: number;
  name: string;
  /** Key of src/config/category-icons.tsx. */
  icon: string;
  /** Hex without "#", one of `PART_COLORS`. */
  color: string;
  /** "saving" also follows what goes into the reserve. */
  kind: PartKind;
  amount_cents: number;
};

export type BudgetPlan = {
  /** What the user wants to organize in a month: the salary, or any other amount. */
  total_cents: number;
  parts: BudgetPart[];
};

/** Where an expense counts: the id of a part, "Livre", or null when it is in no part, and so out of the sums. */
export type BudgetPlace = number | "free" | null;

/** As stored in the lançamentos. */
export type BudgetRow = { budget_rule?: "part" | "free" | null; budget_part_id?: number | null };

export const placeOfRow = ({ budget_rule: rule, budget_part_id: part }: BudgetRow): BudgetPlace => (rule === "free" ? "free" : rule === "part" ? (part ?? null) : null);

/** Spending of a month, grouped. `cents` is positive and includes `pending_cents`, the bills not paid yet. */
export type BudgetEntry = BudgetRow & { cents: number; pending_cents: number };

export type PartStatus = {
  limit_cents: number;
  used_cents: number;
  /** Share of `used_cents` still to be paid this month. */
  pending_cents: number;
  /** Never negative in a part. */
  left_cents: number;
  /** How much the spending passed the limit; 0 for savings, where more is better. */
  over_cents: number;
};

export type BudgetMonth = {
  total_cents: number;
  parts: (Omit<BudgetPart, "amount_cents"> & PartStatus)[];
  /** `left_cents` can be negative here: the month went past the total. */
  free: PartStatus & {
    /** What the other parts took from it by going past their limits. */
    covered_cents: number;
  };
  /** Total minus the savings part and everything that counts. */
  available_cents: number;
  /** Spending of the month in no part. */
  unplaced_cents: number;
};

/** Values of one month that differ from the plan. */
export type MonthValues = { total_cents: number; amounts: Record<number, number> };

export function budgetMonth(plan: BudgetPlan, entries: BudgetEntry[], savedCents: number, own: MonthValues | null = null): BudgetMonth {
  const used = new Map<BudgetPlace, { cents: number; pending: number }>();
  const usedIn = (place: BudgetPlace) => used.get(place) ?? { cents: 0, pending: 0 };
  for (const entry of entries) {
    const place = placeOfRow(entry);
    const sum = usedIn(place);
    used.set(place, { cents: sum.cents + entry.cents, pending: sum.pending + entry.pending_cents });
  }
  const total = own?.total_cents ?? plan.total_cents;
  const parts = plan.parts.map(({ id, name, icon, color, kind, amount_cents }) => {
    // A part created later was not in a month that has its own values.
    const limit = own ? (own.amounts[id] ?? 0) : amount_cents;
    const sum = usedIn(id);
    const cents = sum.cents + (kind === "saving" ? savedCents : 0);
    return {
      id,
      name,
      icon,
      color,
      kind,
      limit_cents: limit,
      used_cents: cents,
      pending_cents: sum.pending,
      left_cents: Math.max(0, limit - cents),
      over_cents: kind === "saving" ? 0 : Math.max(0, cents - limit),
    };
  });
  const covered = parts.reduce((s, p) => s + p.over_cents, 0);
  const free = usedIn("free");
  const limit = total - parts.reduce((s, p) => s + p.limit_cents, 0);
  const left = limit - free.cents - covered;
  return {
    total_cents: total,
    parts,
    free: { limit_cents: limit, used_cents: free.cents, pending_cents: free.pending, left_cents: left, over_cents: Math.max(0, -left), covered_cents: covered },
    available_cents: left + parts.reduce((s, p) => (p.kind === "saving" ? s : s + p.left_cents), 0),
    unplaced_cents: usedIn(null).cents,
  };
}

// Starting points of the step by step. They do not depend on past lançamentos: they have to work on the first day of use.

/** Told apart by color-blind people when side by side in this order, and readable on the light and the dark surfaces. "Livre" has none: it is neutral. */
export const PART_COLORS = ["5468dc", "e8632c", "2488bd", "c2417f", "b97d0c", "8457d1", "d0445c"];

/** First color no part uses yet; after the last one they repeat. */
export function nextColor(used: string[]): string {
  const times = (color: string) => used.filter((c) => c === color).length;
  return PART_COLORS.reduce((best, color) => (times(color) < times(best) ? color : best));
}

export type PartPreset = {
  key: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  kind: PartKind;
  /** Percentage of the total suggested for it. */
  percent: number;
};

/** Together they leave 5% in "Livre". */
export const PART_PRESETS: PartPreset[] = [
  { key: "fixed", name: "Contas fixas", description: "Casa, carro, assinaturas e o que vem todo mês.", icon: "home", color: PART_COLORS[0], kind: "spending", percent: 50 },
  { key: "daily", name: "Dia a dia", description: "Mercado, comida, transporte e saúde.", icon: "cart", color: PART_COLORS[1], kind: "spending", percent: 20 },
  { key: "fun", name: "Lazer", description: "Passeios, compras e presentes.", icon: "games", color: PART_COLORS[2], kind: "spending", percent: 15 },
  { key: "saving", name: "Guardar", description: "O que vai para a reserva ou para investir.", icon: "piggy", color: PART_COLORS[3], kind: "saving", percent: 10 },
];

/** Whole steps that read well for the size of the total: R$ 50, R$ 10 or R$ 1. */
const stepFor = (total: number) => (total >= 100000 ? 5000 : total >= 20000 ? 1000 : 100);

/** One amount for each percentage, in what is left of the total. They shrink together when they do not fit. */
export function suggestAmounts(total: number, taken: number, percents: number[]): number[] {
  const room = Math.max(0, total - taken);
  const wanted = percents.reduce((s, p) => s + p, 0);
  const step = stepFor(total);
  // Multiplied before the division, so an exact share does not lose a step to the floating point.
  const fits = wanted * total <= room * 100;
  return percents.map((p) => Math.floor((fits ? (p * total) / 100 : (p * room) / wanted) / step) * step);
}
