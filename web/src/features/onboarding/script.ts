import type { YelScene } from "@/components/brand/YelActor";
import type { GuideStep } from "./draft";

type Moment = { scene: YelScene; line: string };

// One scene and one line for each step. Lines of up to 75 characters fit the bubble on a phone.
const MOMENTS: Record<GuideStep, Moment> = {
  welcome: { scene: "wave", line: "Oi, eu sou o Yel! Vou te ajudar a deixar tudo pronto. Leva poucos minutos." },
  accounts: { scene: "box", line: "Comece pelo que você tem hoje. Pode ser só uma conta." },
  cards: { scene: "think", line: "Com o fechamento e o vencimento, eu cuido das faturas para você." },
  income: { scene: "grow", line: "Já deixei as mais comuns marcadas. Tire, mude ou crie as suas." },
  expenses: { scene: "explain", line: "Aqui também deixei as mais comuns. Ajuste do seu jeito." },
  tags: { scene: "idle", line: "Tags são opcionais. Servem para juntar gastos de assuntos diferentes." },
};

const DONE: Moment = { scene: "cheer", line: "Prontinho! Agora o Plannu é seu. Bora lançar o primeiro gasto?" };

export const yelMoment = (step: GuideStep, done: boolean): Moment => (done ? DONE : MOMENTS[step]);

export const STEP_TITLES: Record<GuideStep, string> = {
  welcome: "Vamos deixar tudo no seu jeito",
  accounts: "Onde está o seu dinheiro?",
  cards: "Você usa cartão de crédito?",
  income: "Como você quer separar suas receitas?",
  expenses: "Como você quer separar seus gastos?",
  tags: "Quer criar algumas tags?",
};

export const SKIP_LABEL = "Fazer depois";
