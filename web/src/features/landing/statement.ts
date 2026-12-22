// The lines of an invented bank statement and what they become in Lançamentos.
export type Line = { raw: string; value: string; name: string; category: string; icon: string; color: string; cents: number };

export const STATEMENT: readonly Line[] = [
  { raw: "05/12 CRED SALARIO REF 11/26", value: "8300,00C", name: "Salário", category: "Salário", icon: "salary", color: "2e9e6b", cents: 830_000 },
  { raw: "09/12 COMPRA CARTAO SUPERMERC 00417", value: "412,35D", name: "Supermercado", category: "Mercado", icon: "cart", color: "e8632c", cents: -41_235 },
  { raw: "10/12 PAG BOLETO 34191.79001 ALUG", value: "2200,00D", name: "Aluguel", category: "Moradia", icon: "home", color: "5468dc", cents: -220_000 },
  { raw: "12/12 DEB AUT ENERGIA 0098123", value: "187,20D", name: "Conta de luz", category: "Energia", icon: "energy", color: "b97d0c", cents: -18_720 },
  { raw: "14/12 COMPRA DEB POSTO KM 12", value: "198,00D", name: "Posto de combustível", category: "Combustível", icon: "fuel", color: "2488bd", cents: -19_800 },
  { raw: "27/12 COMPRA DEB DROGARIA 7731", value: "74,50D", name: "Farmácia", category: "Saúde", icon: "health", color: "c2417f", cents: -7_450 },
];
