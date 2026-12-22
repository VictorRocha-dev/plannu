// What the guide suggests. Icons are keys of config/category-icons and colors come from CATEGORY_COLORS, so every suggestion
// looks like the categories the person makes later. The API keeps only four categories of its own (transfers, invoice payment and
// the two balance adjustments), so none of these exist yet and nothing here repeats them.

/** What a category can be made of: the system ones are the API's own. */
export type MoneyKind = "expense" | "income";

export type CategoryPreset = { name: string; kind: MoneyKind; icon: string; color: string; group: string };

const FIXED = "Custos fixos";
const DAILY = "Dia a dia";
const LEISURE = "Lazer";
const HEALTH = "Saúde e bem-estar";
const INCOME = "Receitas";

export const CATEGORY_GROUPS = [FIXED, DAILY, LEISURE, HEALTH, INCOME] as const;

const expense = (group: string, color: string, name: string, icon: string): CategoryPreset => ({ name, kind: "expense", icon, color, group });

export const CATEGORY_PRESETS: CategoryPreset[] = [
  expense(FIXED, "4f46e5", "Moradia", "home"),
  expense(FIXED, "f59e0b", "Luz e água", "energy"),
  expense(FIXED, "3b82f6", "Internet", "internet"),
  expense(FIXED, "8b5cf6", "Celular", "phone"),
  expense(FIXED, "a855f7", "Assinaturas", "subscriptions"),
  expense(FIXED, "0f766e", "Educação", "education"),
  expense(FIXED, "64748b", "Impostos e taxas", "taxes"),
  expense(DAILY, "22c55e", "Mercado", "cart"),
  expense(DAILY, "f97316", "Restaurantes", "food"),
  expense(DAILY, "06b6d4", "Transporte", "transport"),
  expense(DAILY, "78716c", "Carro", "car"),
  expense(DAILY, "eab308", "Compras", "shopping"),
  expense(DAILY, "ec4899", "Cuidados pessoais", "personal_care"),
  expense(DAILY, "84cc16", "Pets", "pets"),
  expense(LEISURE, "f43f5e", "Passeios e eventos", "events"),
  expense(LEISURE, "14b8a6", "Viagens", "travel"),
  expense(LEISURE, "ec4899", "Bares e cafés", "drinks"),
  expense(LEISURE, "8b5cf6", "Cinema e jogos", "cinema"),
  expense(LEISURE, "f97316", "Presentes", "gifts"),
  expense(HEALTH, "ef4444", "Saúde", "health"),
  expense(HEALTH, "16a34a", "Academia e esportes", "gym"),
  { name: "Salário", kind: "income", icon: "salary", color: "16a34a", group: INCOME },
  { name: "Renda extra", kind: "income", icon: "work", color: "14b8a6", group: INCOME },
  { name: "Rendimentos", kind: "income", icon: "growth", color: "3b82f6", group: INCOME },
  { name: "Reembolsos", kind: "income", icon: "money", color: "84cc16", group: INCOME },
];

/** Group of the categories the person adds or already had. */
export const OWN_GROUP = "Minhas categorias";

/** Generic and none picked: tags are the person's own way of grouping, so the guide only shows what is possible. */
export const TAG_PRESETS = ["Viagem", "Casa", "Trabalho", "Presente", "Reembolsável", "Parcelado", "Essencial", "Supérfluo"];

/** The banks and cards offered first: by their ids in config/institutions. */
export const POPULAR_BANK_IDS = ["nubank", "itau", "bradesco", "bb", "caixa", "santander", "intermedium", "c6bank", "mercadopago", "picpay", "xp", "sicredi"];
