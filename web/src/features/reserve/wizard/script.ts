import type { YelScene } from "@/components/brand/YelActor";
import type { WizardStep } from "./draft";

type Moment = { scene: YelScene; line: string };

// One scene and one line for each step, whatever is picked in it. Lines of up to 75 characters fit the bubble on a phone.
const MOMENTS: Record<WizardStep, Moment> = {
  intro: { scene: "wave", line: "Oi, eu sou o Yel! Vou montar a sua reserva com você. É rápido." },
  target: { scene: "think", line: "É só multiplicar o que você gasta em um mês pelos meses que quer cobrir." },
  place: { scene: "box", line: "Separado, esse dinheiro não se mistura com o do dia a dia." },
  yield: { scene: "grow", line: "O importante aqui é estar seguro e fácil de sacar. Render é um bônus." },
  plan: { scene: "save", line: "Comece com um valor que cabe no seu mês. Dá para mudar quando quiser." },
  review: { scene: "idle", line: "Tudo pronto por aqui. Confira e ajuste o que quiser." },
};

/** What Yel does and says. */
export function yelMoment(step: WizardStep, editing: boolean, done: boolean): Moment {
  if (done) return { scene: "cheer", line: "Conseguimos! Agora é uma etapa de cada vez." };
  return step === "review" && editing ? { scene: "idle", line: "O que você quer mudar?" } : MOMENTS[step];
}

export function stepTitle(step: WizardStep, editing: boolean): string {
  switch (step) {
    case "intro":
      return "O que é a reserva de emergência";
    case "target":
      return "Quanto você quer ter?";
    case "place":
      return "Onde o dinheiro vai ficar?";
    case "yield":
      return "Quanto já tem e quanto rende?";
    case "plan":
      return "Como você quer chegar lá?";
    case "review":
      return editing ? "Sua reserva" : "Confira sua reserva";
  }
}
