// SVG geometry of the report charts.

export type Point = [x: number, y: number];

const round = (n: number) => String(Math.round(n * 100) / 100);

/** Monotone cubic curve (Fritsch-Carlson): smooth peaks, and flat stretches stay flat. */
export function smoothPath(points: Point[]): string {
  if (!points.length) return "";
  const start = `M${round(points[0][0])},${round(points[0][1])}`;
  if (points.length === 1) return start;
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangents = points.map((_, i) => {
    const before = slopes[i - 1];
    const after = slopes[i];
    if (before === undefined) return after;
    if (after === undefined) return before;
    if (before * after <= 0) return 0;
    return Math.sign(before) * Math.min(Math.abs(before + after) / 2, 3 * Math.abs(before), 3 * Math.abs(after));
  });
  return points.slice(1).reduce((path, [x, y], i) => {
    const [x0, y0] = points[i];
    const third = (x - x0) / 3;
    return `${path}C${round(x0 + third)},${round(y0 + third * tangents[i])} ${round(x - third)},${round(y - third * tangents[i + 1])} ${round(x)},${round(y)}`;
  }, start);
}

/** Ring slice centered on 0,0 from `from` to `to` (fractions of a turn, clockwise from the top). */
export function donutSlice(outer: number, inner: number, from: number, to: number): string {
  const at = (r: number, turn: number) => `${round(r * Math.sin(turn * 2 * Math.PI))},${round(-r * Math.cos(turn * 2 * Math.PI))}`;
  // Two arcs per edge, so a slice that takes the whole ring still draws.
  const mid = (from + to) / 2;
  const arc = (r: number, sweep: 0 | 1, ...turns: number[]) => turns.map((t) => `A${r},${r} 0 0 ${sweep} ${at(r, t)}`).join("");
  return `M${at(outer, from)}${arc(outer, 1, mid, to)}L${at(inner, to)}${arc(inner, 0, mid, from)}Z`;
}

/** Round values (1, 2, 2.5 or 5 × 10ⁿ apart) that cover `min`..`max` and always include zero: the gridlines of a chart. */
export function niceTicks(min: number, max: number, intervals = 4): number[] {
  const low = Math.min(0, min);
  const high = Math.max(0, max);
  if (low === high) return [0, 1];
  const rough = (high - low) / intervals;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = power * ([1, 2, 2.5, 5, 10].find((n) => n * power >= rough) ?? 10);
  const first = Math.floor(low / step);
  return Array.from({ length: Math.ceil(high / step) - first + 1 }, (_, i) => (first + i) * step);
}

const AXIS_NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });

/** Cents as a short axis label: "R$ 500", "R$ 2,5 mil", "-R$ 1 mil". */
export function axisMoney(cents: number): string {
  const reais = Math.abs(cents) / 100;
  const [value, unit] = reais >= 1_000_000 ? [reais / 1_000_000, " mi"] : reais >= 1000 ? [reais / 1000, " mil"] : [reais, ""];
  return `${cents < 0 ? "-" : ""}R$ ${AXIS_NUMBER.format(value)}${unit}`;
}
