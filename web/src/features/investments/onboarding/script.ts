import type { YelScene } from "@/components/brand/YelActor";
import type { AssetClass } from "@/domain/investments";
import type { OnboardingStep } from "./draft";

type Moment = { scene: YelScene; line: string };

// One scene and one line for each step. Lines of up to 75 characters fit the bubble on a phone. Never what to buy.
const MOMENTS: Record<"intro" | "place" | "classes" | "review", Moment> = {
  intro: { scene: "wave", line: "Oi! Vamos juntar seus investimentos em um lugar só? É rápido." },
  place: { scene: "box", line: "Uma conta separada deixa esse dinheiro longe do dia a dia." },
  classes: { scene: "think", line: "Pode marcar mais de um. Na dúvida, o app da corretora mostra o tipo." },
  review: { scene: "idle", line: "Tudo pronto por aqui. Confira e ajuste o que quiser." },
};

const CLASS_LINES: Record<AssetClass, Moment> = {
  fixed: { scene: "explain", line: "O app do banco mostra quanto rende, como 100% do CDI." },
  fund: { scene: "explain", line: "Basta o nome e quanto você aplicou. O valor de hoje vem depois." },
  stock: { scene: "explain", line: "A quantidade e o preço médio estão no app da corretora." },
  fii: { scene: "explain", line: "Os fundos imobiliários terminam em 11, como HGLG11." },
  etf: { scene: "explain", line: "A quantidade e o preço médio estão no app da corretora." },
  bdr: { scene: "explain", line: "BDRs terminam em 34 ou 35, como AAPL34." },
  crypto: { scene: "explain", line: "A quantidade pode ter casas decimais, como 0,005 BTC." },
};

export function yelMoment(step: OnboardingStep, done: boolean, watchOnly: boolean): Moment {
  if (done) return { scene: "cheer", line: watchOnly ? "Pronto! Explore o mercado no seu ritmo." : "Pronto! Agora é só acompanhar, no seu ritmo." };
  return step in MOMENTS ? MOMENTS[step as keyof typeof MOMENTS] : CLASS_LINES[step as AssetClass];
}

const CLASS_TITLES: Record<AssetClass, string> = {
  fixed: "Sua renda fixa",
  fund: "Seus fundos",
  stock: "Suas ações",
  fii: "Seus fundos imobiliários",
  etf: "Seus ETFs",
  bdr: "Seus BDRs",
  crypto: "Suas criptomoedas",
};

export function stepTitle(step: OnboardingStep): string {
  switch (step) {
    case "intro":
      return "Seus investimentos em um só lugar";
    case "place":
      return "Onde ficam seus investimentos?";
    case "classes":
      return "O que você tem ou quer começar?";
    case "review":
      return "Confira antes de salvar";
    default:
      return CLASS_TITLES[step];
  }
}
