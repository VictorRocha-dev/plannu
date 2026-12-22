import type { HostStep } from "./content";

// What the terminal of the self-hosting section shows, line by line, and how much of it is typed at a given progress.

export type TerminalLine = { kind: "command" | "output"; text: string; step: number };

export const linesOf = (steps: readonly HostStep[]): TerminalLine[] =>
  steps.flatMap((step, index) => [...step.commands.map((text) => ({ kind: "command" as const, text, step: index })), ...step.output.map((text) => ({ kind: "output" as const, text, step: index }))]);

/** Commands take their letters; an output appears at once, after a breath. */
const cost = (line: TerminalLine) => (line.kind === "command" ? line.text.length : 10);

/** How many letters of each line are there, and the step being typed. `count` is the last step when everything is. */
export function typedAt(progress: number, lines: readonly TerminalLine[]): { letters: number[]; step: number; done: boolean } {
  const total = lines.reduce((sum, line) => sum + cost(line), 0);
  let left = Math.max(0, Math.min(1, progress)) * total;
  let step = lines[0]?.step ?? 0;
  const letters = lines.map((line) => {
    const price = cost(line);
    const got = Math.min(price, left);
    if (got > 0) step = line.step;
    left -= got;
    if (line.kind === "output") return got >= price - 0.001 ? line.text.length : 0;
    return Math.floor(got + 0.001);
  });
  return { letters, step, done: progress >= 1 };
}
