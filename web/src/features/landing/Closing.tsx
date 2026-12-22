import { cx } from "@/lib/cx";
import { MainButton } from "./CodeButton";
import { CLOSING } from "./content";
import { TYPE, WRAP } from "./layout";

/** One last line, with the main button. It stands right above the footer, whose edge is Yel's last stop: the space below is his. */
export function Closing() {
  return (
    <section aria-labelledby="closing-title" className="border-t border-line pt-14 pb-32 sm:pt-20">
      <div className={cx(WRAP, "flex flex-wrap items-end justify-between gap-x-12 gap-y-7")}>
        <div className="max-w-[720px]">
          <h2 id="closing-title" className="text-[clamp(34px,4.4vw,60px)] leading-[1.04] font-semibold tracking-[-0.035em] text-balance text-ink">
            {CLOSING.title}
          </h2>
          <p className={cx(TYPE.lead, "mt-4 text-ink-muted")}>{CLOSING.text}</p>
        </div>
        <MainButton />
      </div>
    </section>
  );
}
