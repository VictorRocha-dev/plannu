import type { ReactNode } from "react";
import { PageLogo } from "@/components/brand/Logo";
import { YelScene, type YelSceneVariant } from "@/components/brand/YelScene";
import { Confetti } from "@/components/wizard/Confetti";

/**
 * How a payment ended, alone on the screen: no menu and no bar, only the logo, Yel, what happened and what to do next. Shared by
 * the success page and the refusal, so both look like the same moment.
 */
export function ResultScreen({ scene, title, text, children, actions, celebrate = false }: { scene: YelSceneVariant; title: string; text: ReactNode; /** The details, between the text and the buttons. */ children?: ReactNode; actions: ReactNode; celebrate?: boolean }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-col items-center overflow-hidden bg-page px-5 py-8 text-ink sm:py-10">
      <div aria-hidden="true" className="pointer-events-none absolute -top-56 left-1/2 -z-10 size-[46rem] -translate-x-1/2 rounded-full bg-accent-soft opacity-80 blur-3xl" />
      <PageLogo height={40} />
      <div className="relative my-auto flex w-full max-w-md flex-col items-center py-8 text-center">
        {celebrate ? <Confetti origin="top-[130px] left-1/2" /> : null}
        <YelScene variant={scene} size={210} />
        <div role="status" aria-live="polite" className="relative z-20 mt-5">
          <h1 className="text-[27px] leading-tight font-semibold tracking-tight text-balance sm:text-[31px]">{title}</h1>
          <p className="mt-3 text-[15.5px] leading-relaxed text-pretty text-ink-muted">{text}</p>
        </div>
        {children}
        <div className="mt-7 grid w-full gap-2.5">{actions}</div>
      </div>
    </div>
  );
}
