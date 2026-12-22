import { formatBRL } from "@/domain/money";

/** The line that closes the month, under Yel's jumps on day 31. `left` is in cents. */
export const closingLine = (left: number) => `Mês fechado. Sobraram ${formatBRL(left).replace(" ", "\u00a0")}.`;
