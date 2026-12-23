// Budget: an amount for the month split into parts. Each expense counts in the part the user picks for it; what no part takes is "Livre".

export type PartKind = "spending" | "saving";

export type BudgetPart = {
  id: string;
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
export type BudgetPlace = string | null;

/** As stored in the lançamentos. */
export type BudgetRow = { budget_rule?: "part" | "free" | null; budget_part_id?: string | null };

export const placeOfRow = ({ budget_rule: rule, budget_part_id: part }: BudgetRow): BudgetPlace => (rule === "free" ? "free" : rule === "part" ? (part ?? null) : null);

export type PartStatus = {
  limit_cents: number;
  /** Only what was paid. A card purchase counts when it is made. */
  used_cents: number;
  /** Committed: still to be paid this month, and not in `used_cents`. */
  pending_cents: number;
  /** Never negative in a part. */
  left_cents: number;
  /** The limit minus used and pending; negative when the pending does not fit. */
  after_pending_cents: number;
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
  /** Total minus the savings part and everything paid that counts. */
  available_cents: number;
  /** `available_cents` minus what is still to be paid. */
  available_after_pending_cents: number;
  /** Spending of the month in no part, paid or not. */
  unplaced_cents: number;
};

/** Values of one month that differ from the plan. */
export type MonthValues = { total_cents: number; amounts: Record<string, number> };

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
