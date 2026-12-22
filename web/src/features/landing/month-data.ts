// The month of "Um mês inteiro no Plannu": an invented one, day by day, in cents. What the screen shows on a day is worked out
// from the entries, as the app does, so the numbers always agree with each other.

export type PartId = "housing" | "food" | "transport" | "health" | "leisure";
export type Entry = { day: number; name: string; category: string; icon: string; color: string; cents: number; part?: PartId; saved?: true };

export const DAYS = 31;
export const START = { balance: 231_000, reserve: 1_499_547, target: 3_150_000 };

export const PARTS: readonly { id: PartId; name: string; icon: string; color: string; limit: number }[] = [
  { id: "housing", name: "Moradia", icon: "home", color: "5468dc", limit: 330_000 },
  { id: "food", name: "Mercado e comida", icon: "cart", color: "e8632c", limit: 160_000 },
  { id: "transport", name: "Transporte", icon: "car", color: "2488bd", limit: 60_000 },
  { id: "health", name: "Saúde", icon: "health", color: "c2417f", limit: 45_000 },
  { id: "leisure", name: "Lazer", icon: "events", color: "b97d0c", limit: 60_000 },
];

export const ENTRIES: readonly Entry[] = [
  { day: 2, name: "Padaria", category: "Mercado", icon: "cart", color: "e8632c", cents: -3_480, part: "food" },
  { day: 5, name: "Salário", category: "Salário", icon: "salary", color: "2e9e6b", cents: 830_000 },
  { day: 6, name: "Guardado na reserva", category: "Reserva", icon: "piggy", color: "8457d1", cents: -70_000, saved: true },
  { day: 7, name: "Academia", category: "Saúde", icon: "gym", color: "c2417f", cents: -12_990, part: "health" },
  { day: 9, name: "Supermercado", category: "Mercado", icon: "cart", color: "e8632c", cents: -41_235, part: "food" },
  { day: 10, name: "Aluguel", category: "Moradia", icon: "home", color: "5468dc", cents: -220_000, part: "housing" },
  { day: 11, name: "Condomínio", category: "Moradia", icon: "home", color: "5468dc", cents: -48_000, part: "housing" },
  { day: 12, name: "Conta de luz", category: "Energia", icon: "energy", color: "b97d0c", cents: -18_720, part: "housing" },
  { day: 14, name: "Posto de combustível", category: "Combustível", icon: "fuel", color: "2488bd", cents: -19_800, part: "transport" },
  { day: 15, name: "Internet", category: "Moradia", icon: "internet", color: "2488bd", cents: -11_990, part: "housing" },
  { day: 17, name: "Jantar com amigos", category: "Restaurantes", icon: "pizza", color: "e8632c", cents: -14_280, part: "food" },
  { day: 19, name: "Cinema", category: "Lazer", icon: "cinema", color: "b97d0c", cents: -9_600, part: "leisure" },
  { day: 21, name: "Projeto freelance", category: "Renda extra", icon: "money", color: "2e9e6b", cents: 90_000 },
  { day: 23, name: "Supermercado", category: "Mercado", icon: "cart", color: "e8632c", cents: -38_610, part: "food" },
  { day: 25, name: "Presente", category: "Lazer", icon: "gifts", color: "b97d0c", cents: -18_000, part: "leisure" },
  { day: 27, name: "Farmácia", category: "Saúde", icon: "health", color: "c2417f", cents: -7_450, part: "health" },
  { day: 29, name: "Corrida de aplicativo", category: "Transporte", icon: "transport", color: "2488bd", cents: -2_890, part: "transport" },
];

export const used = (part: PartId, day: number) => -ENTRIES.filter((e) => e.part === part && e.day <= day).reduce((sum, e) => sum + e.cents, 0);

export function monthAt(day: number) {
  const past = ENTRIES.filter((e) => e.day <= day);
  return {
    balance: past.reduce((sum, e) => sum + e.cents, START.balance),
    reserve: past.reduce((sum, e) => sum - (e.saved ? e.cents : 0), START.reserve),
    /** The last ones first, as in Lançamentos. */
    latest: past.slice(-4).reverse(),
    parts: PARTS.map((part) => ({ ...part, used: used(part.id, day) })),
  };
}

/** The day of a progress from 0 to 1: a short wait at the start and a longer one on the last day, for the celebration. */
export const dayAt = (progress: number) => Math.min(DAYS, Math.max(1, Math.round(1 + ((progress - 0.04) / 0.8) * (DAYS - 1))));

/** What the month leaves on the account: its last balance less the first. */
export const leftOver = () => monthAt(DAYS).balance - START.balance;
