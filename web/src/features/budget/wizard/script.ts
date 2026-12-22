import type { YelScene } from "@/components/brand/YelActor";
import { shortMoney } from "../../reserve/status";
import type { BudgetStep } from "./draft";

/** Inside a sentence, where "R$" must not part from its value at the end of a line. */
export const textMoney = (cents: number) => shortMoney(cents).replace(/\s/, "\u00a0");

type Moment = { scene: YelScene; line: string };

// One scene and one line for each step. Lines of up to 75 characters fit the bubble on a phone.
const MOMENTS: Record<BudgetStep, Moment> = {
  intro: { scene: "wave", line: "Oi, eu sou o Yel! Vamos organizar o seu mês juntos. É rápido." },
  total: { scene: "grow", line: "Pense em um valor que combina com o seu mês. Dá para mudar depois." },
  parts: { scene: "explain", line: "Deixe do seu jeito. Nome, ícone e cor, você escolhe." },
  amounts: { scene: "think", line: "Comece pelo que é mais importante para você. Eu faço as contas." },
  review: { scene: "idle", line: "O que você quer mudar?" },
};

/** What Yel does and says. */
export const yelMoment = (step: BudgetStep, done: boolean): Moment => (done ? { scene: "cheer", line: "Conseguimos! Seu mês já tem um plano, e ele é todo seu." } : MOMENTS[step]);

export const STEP_TITLES: Record<BudgetStep, string> = {
  intro: "O que é o orçamento",
  total: "Quanto você quer organizar por mês?",
  parts: "Como você quer dividir?",
  amounts: "Quanto vai para cada parte?",
  review: "Seu orçamento",
};
