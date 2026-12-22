// The invented statement of "Do extrato bagunçado ao mês em ordem". Everything the section shows (the raw lines, the steps, the new
// entries and the final panel) is worked out from the lists below, so the numbers always agree with each other.

export type SourceId = "account" | "card" | "sheet";
export type Source = { id: SourceId; name: string; file: string };
export type Line = {
  id: string;
  source: SourceId;
  /** As the file has it, in the monospaced font. */
  raw: string;
  /** The amount as the file writes it. */
  value: string;
  date: string;
  name: string;
  category: string;
  icon: string;
  color: string;
  cents: number;
  /** Money of the card goes to its bill, not to an account. */
  onCard?: true;
  installment?: { number: number; total: number };
  /** The app already has it, so it is left out of what is saved. */
  duplicate?: true;
};

// What the import really reads: OFX and CSV files (the field accepts .ofx, .qfx, .csv and .txt).
export const SOURCES: readonly Source[] = [
  { id: "account", name: "Extrato da conta", file: ".ofx" },
  { id: "card", name: "Fatura do cartão", file: ".csv" },
  { id: "sheet", name: "Extrato em planilha", file: ".csv" },
];

export const LINES: readonly Line[] = [
  { id: "salary", source: "account", raw: "CRED SALARIO REF 12/26", value: "+8300,00", date: "05/12", name: "Salário", category: "Salário", icon: "salary", color: "2e9e6b", cents: 830_000 },
  { id: "rent", source: "account", raw: "PAG BOLETO ALUGUEL", value: "-2200,00", date: "10/12", name: "Aluguel", category: "Moradia", icon: "home", color: "5468dc", cents: -220_000 },
  { id: "market", source: "card", raw: "SUPERMERC 00417", value: "-412,35", date: "09/12", name: "Supermercado", category: "Mercado", icon: "cart", color: "e8632c", cents: -41_235, onCard: true },
  { id: "shop", source: "card", raw: "ELETROLAR PARC 03/10", value: "-189,90", date: "14/12", name: "Eletrolar", category: "Compras", icon: "shopping", color: "8457d1", cents: -18_990, onCard: true, installment: { number: 3, total: 10 } },
  { id: "energy", source: "sheet", raw: "DEB AUT ENERGIA 0098123", value: "-187,20", date: "12/12", name: "Conta de luz", category: "Energia", icon: "energy", color: "b97d0c", cents: -18_720, duplicate: true },
];

/** The four things the import does to the lines, each with the line it is shown on. */
export type StepId = "read" | "category" | "installment" | "duplicate";
export const STEP_LINES: Record<StepId, string> = { read: "salary", category: "market", installment: "shop", duplicate: "energy" };
export const STEP_ORDER: readonly StepId[] = ["read", "category", "installment", "duplicate"];

export const lineOf = (id: string): Line => {
  const line = LINES.find((l) => l.id === id);
  if (!line) throw new Error(`No statement line ${id}`);
  return line;
};

export const linesOf = (source: SourceId) => LINES.filter((l) => l.source === source);

// Where the money was before the file: the same balance as the month of the next section, and a savings account.
export const BEFORE = { checking: 231_000, savings: 1_250_000 };
/** The budget part the market line falls in, and what it can spend. */
export const PART = { name: "Mercado e comida", limit: 160_000 };

const total = (lines: readonly Line[]) => lines.reduce((sum, l) => sum + l.cents, 0);

/** What the visitor gets once the list is checked and saved: the lines that are new. */
export function outcome() {
  const saved = LINES.filter((l) => !l.duplicate);
  const toAccount = saved.filter((l) => !l.onCard);
  const income = total(saved.filter((l) => l.cents > 0));
  const expenses = -total(saved.filter((l) => l.cents < 0));
  const checking = BEFORE.checking + total(toAccount);
  /** The balance after each entry of the accounts, oldest first, for the line. */
  let running = BEFORE.checking + BEFORE.savings;
  const series = [running, ...[...toAccount].sort((a, b) => a.date.localeCompare(b.date)).map((l) => (running += l.cents))];
  return {
    saved,
    skipped: LINES.length - saved.length,
    income,
    expenses,
    checking,
    savings: BEFORE.savings,
    balanceBefore: BEFORE.checking + BEFORE.savings,
    balance: checking + BEFORE.savings,
    checkingChange: total(toAccount),
    series,
    partUsed: -total(saved.filter((l) => l.id === "market")),
  };
}
