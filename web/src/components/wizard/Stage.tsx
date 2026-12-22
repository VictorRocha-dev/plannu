import { YelActor, type YelScene } from "@/components/brand/YelActor";
import { YelScene as YelLoop, type YelSceneVariant } from "@/components/brand/YelScene";
import { cx } from "@/lib/cx";
import { Confetti } from "./Confetti";
import css from "./wizard.module.css";

/** Yel and his speech bubble: above the step on phones, beside it on wide screens. He stays mounted from start to end. */
export function Stage({ scene, line, lineId, celebrating, loop }: { scene: YelScene; line: string; lineId: string; celebrating: boolean; /** Yel in a lively loop (the shared scene) instead of a single gesture. */ loop?: YelSceneVariant }) {
  return (
    <div className="bg-accent-soft px-4 py-4 sm:px-8 lg:p-8">
      <div className="flex items-center gap-3 sm:gap-5 lg:sticky lg:top-8 lg:min-h-[min(560px,calc(100dvh-9rem))] lg:flex-col-reverse lg:justify-center lg:gap-6">
        <div className="relative shrink-0">
          {celebrating ? (
            <div className={cx(css.burst, "absolute inset-0")}>
              <Confetti />
            </div>
          ) : null}
          {loop ? (
            <YelLoop variant={loop} size={190} className="relative h-[110px] w-[137px] lg:h-[190px] lg:w-[237px]" />
          ) : (
            <YelActor scene={scene} size={190} className="relative h-[110px] w-[137px] lg:h-[190px] lg:w-[237px]" />
          )}
        </div>
        {/* Room for the longest line, so neither Yel nor the step below moves from one to the next. */}
        <div className="flex min-h-32 min-w-0 items-center lg:h-40 lg:items-end">
          <p key={line} id={lineId} className={cx(css.bubble, "relative rounded-2xl bg-surface px-3.5 py-3 text-[14px] leading-5 text-ink lg:max-w-[300px] lg:px-5 lg:py-4 lg:text-[16px] lg:leading-6")}>
            <span aria-hidden="true" className="absolute top-1/2 -left-1.5 size-3.5 -translate-y-1/2 rotate-45 rounded-[3px] bg-surface lg:top-auto lg:-bottom-1.5 lg:left-1/2 lg:-translate-x-1/2 lg:translate-y-0" />
            <span className="relative">{line}</span>
          </p>
        </div>
      </div>
    </div>
  );
}
