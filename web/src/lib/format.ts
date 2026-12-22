export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Rate fraction → percent text for inputs, e.g. 0.155 → "15,5". */
const percentInput = (rate: number) => String(Math.round(rate * 10000) / 100).replace(".", ",");

/** Rate fraction → label, e.g. 0.07 → "7%". */
export const formatPercent = (rate: number) => `${percentInput(rate)}%`;
