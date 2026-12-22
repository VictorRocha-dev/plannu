import type { Period, SeriesSection } from "@/domain/reports";
import { csvAmount, csvText } from "@/features/transactions/csv";

export { downloadCsv } from "@/features/transactions/csv";

/** Categories × periods, in the app's CSV dialect (BOM, semicolon, comma decimals: opens straight in Excel). */
export function seriesCsv(sections: SeriesSection[], periods: Period[]): string {
  const header = ["Tipo", "Categoria", ...periods.map((p) => p.label)];
  const lines = sections.flatMap((s) => s.lines.map((l) => [s.kind === "expense" ? "Despesas" : "Receitas", csvText(l.name), ...l.values.map(csvAmount)]));
  return `﻿${[header, ...lines].map((line) => line.join(";")).join("\r\n")}`;
}
