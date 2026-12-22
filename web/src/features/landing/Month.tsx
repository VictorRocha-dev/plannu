"use client";

import { useInView, useMotionValueEvent } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Highlight } from "@/components/common/Card";
import { Amount } from "@/components/finance/Amount";
import { CategoryMark } from "@/components/finance/CategoryMark";
import { PartMark } from "@/components/finance/PartMark";
import { formatAmount, formatBRL } from "@/domain/money";
import { partTones } from "@/features/budget/parts";
import { cx } from "@/lib/cx";
import { playFeedback, primeFeedback } from "@/lib/feedback";
import { Confetti } from "./Confetti";
import { MONTH, SECTION_IDS } from "./content";
import { TYPE, WRAP } from "./layout";
import { closingLine } from "./month-content";
import { DAYS, dayAt, ENTRIES, leftOver, monthAt, START } from "./month-data";
import { usePin } from "./pin";
import { SoundSwitch } from "./SoundSwitch";
import "./month.css";
import { tell, watch } from "./yel/director";
import { Perch } from "./yel/Perch";

const CARD = "rounded-[20px] border border-line bg-surface p-4 sm:p-6";
const HAPPENS = new Map(ENTRIES.map((entry) => [entry.day, entry]));

function Bar({ share, color }: { share: number; color: { fill: string; track: string } }) {
  return (
    <span className="block h-2.5 overflow-hidden rounded-full" style={{ background: color.track }}>
      <span className="block h-full origin-left rounded-full transition-transform duration-500 ease-out" style={{ background: color.fill, transform: `scaleX(${Math.min(1, share)})` }} />
    </span>
  );
}

/** Scrolling makes the days go by. The balance, the entries, the budget and the reserve follow, and Yel walks the calendar. */
export function Month() {
  const track = useRef<HTMLDivElement>(null);
  const { pinned, progress } = usePin(track);
  const [reached, setReached] = useState(1);
  const day = pinned ? reached : DAYS;
  useMotionValueEvent(progress, "change", (p) => setReached(dayAt(p)));
  const [burst, setBurst] = useState(0);
  useEffect(() => {
    const cents = HAPPENS.get(day)?.cents ?? 0;
    // The last day makes him glad: he jumps for joy once, then stays happy. Before it, he is calm again with no jump.
    if (day === DAYS) tell("month", { to: (day - 0.5) / DAYS, act: "celebrate", mood: "glad" });
    else tell("month", { to: (day - 0.5) / DAYS, act: cents > 500_000 ? "cheer" : cents ? "nod" : undefined, mood: "calm" });
  }, [day]);
  // The confetti goes up with his first jump, not with the day: after a fast scroll he still has the walk to do.
  // The success sound of the app goes with it, every time.
  useEffect(
    () =>
      watch((id, act) => {
        if (id !== "month" || act !== "celebrate") return;
        setBurst((n) => n + 1);
        primeFeedback();
        playFeedback("created");
      }),
    [],
  );
  // Most browsers only allow sound after a click, a tap or a key, and scrolling is none of them: the first one anywhere on the page
  // gets it ready. Some allow it without any (a site the person often visits), so it is also tried when the month comes into view.
  // The press counts as well as the release: dragging something ends without one.
  const seen = useInView(track, { once: true });
  useEffect(() => {
    if (seen) primeFeedback();
  }, [seen]);
  useEffect(() => {
    const events = ["pointerdown", "pointerup", "keydown"] as const;
    const prime = (event: Event) => {
      // The switch decides for itself: readied by its own press, it would already be on when the click comes, and turn off.
      if (!(event.target instanceof Element && event.target.closest("[data-sound]"))) primeFeedback();
    };
    events.forEach((name) => addEventListener(name, prime, true));
    return () => events.forEach((name) => removeEventListener(name, prime, true));
  }, []);
  const { balance, reserve, latest, parts } = monthAt(day);

  return (
    <section id={SECTION_IDS.month} aria-labelledby="month-title" className="border-t border-line">
      <div ref={track} className="lp-pin" style={{ "--pin": "380vh" } as React.CSSProperties}>
        <div className="lp-pin-stage py-20 lg:[@media(max-height:680px)]:pt-[72px] lg:[@media(max-height:680px)]:pb-0">
          <div className={WRAP}>
            <div className="flex items-end justify-between gap-x-6 sm:gap-x-10">
              <div className="max-w-[640px] lg:[@media(max-height:680px)]:flex lg:[@media(max-height:680px)]:max-w-none lg:[@media(max-height:680px)]:items-center lg:[@media(max-height:680px)]:gap-5">
                <h2 id="month-title" className={cx(TYPE.h2, "max-sm:text-[27px]")}>
                  {MONTH.title}
                </h2>
                <p className={cx(TYPE.lead, "mt-3 text-ink-muted max-sm:hidden lg:[@media(max-height:780px)]:hidden")}>{MONTH.lead}</p>
                <SoundSwitch className="mt-2.5 max-sm:[@media(max-height:800px)]:mt-1.5 sm:mt-3 lg:[@media(max-height:680px)]:mt-1" />
              </div>
              <p className="flex items-baseline gap-2.5" aria-hidden="true">
                <span className="text-[17px] text-ink-muted sm:text-[19px]">Dia</span>
                <span className="num text-[clamp(52px,7.4vw,112px)] leading-[0.8] font-semibold tracking-[-0.05em] text-accent lg:[@media(max-height:780px)]:text-[68px]">{day}</span>
              </p>
            </div>

            <div className="mt-6 grid gap-3 max-sm:[@media(max-height:800px)]:mt-3 sm:mt-9 lg:[@media(max-height:780px)]:mt-5 lg:[@media(max-height:680px)]:mt-3 sm:gap-5 md:grid-cols-2 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.15fr)_minmax(0,0.9fr)]">
              <div className={CARD}>
                <Highlight label="Saldo geral">
                  <span className="num">
                    <span className="mr-1.5 text-[14px] font-normal text-ink-muted">R$</span>
                    {formatAmount(balance)}
                  </span>
                </Highlight>
                <ul className="mt-5 grid gap-3.5 border-t border-line pt-5 max-md:hidden lg:h-[238px] lg:content-start lg:overflow-hidden lg:[@media(max-height:780px)]:h-[178px] lg:[@media(max-height:680px)]:h-[124px]">
                  {latest.map((entry) => (
                    <li key={`${entry.day}-${entry.name}`} className="lp-arrive flex items-center gap-3">
                      <CategoryMark color={entry.color} icon={entry.icon} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] leading-tight font-medium text-ink">{entry.name}</span>
                        <span className="block text-[13px] text-ink-muted">Dia {entry.day}</span>
                      </span>
                      <Amount cents={entry.cents} className="text-[15px] font-semibold" />
                    </li>
                  ))}
                </ul>
              </div>

              <div className={CARD}>
                <h3 className="text-[17px] font-semibold tracking-tight text-ink">Orçamento</h3>
                <ul className="mt-4 grid gap-3 max-sm:[@media(max-height:800px)]:mt-3 max-sm:[@media(max-height:800px)]:gap-2 sm:mt-5 sm:gap-[18px] lg:[@media(max-height:780px)]:gap-2">
                  {parts.map((part) => (
                    <li key={part.id} className="flex items-center gap-3 max-sm:last:hidden max-sm:[@media(max-height:740px)]:nth-last-2:hidden lg:[@media(max-height:680px)]:last:hidden">
                      <PartMark icon={part.icon} color={part.color} size={34} />
                      <span className="min-w-0 flex-1">
                        <span className="mb-1.5 flex items-baseline justify-between gap-3 text-[14.5px]">
                          <span className="truncate font-medium text-ink">{part.name}</span>
                          <span className="num shrink-0 text-ink-muted">{formatBRL(part.limit - part.used)} livres</span>
                        </span>
                        <Bar share={part.used / part.limit} color={partTones(part.color)} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className={cx(CARD, "flex flex-col max-md:hidden md:max-lg:col-span-2")}>
                <h3 className="text-[17px] font-semibold tracking-tight text-ink">Reserva de emergência</h3>
                <p className="num mt-2 text-[24px] leading-tight font-semibold tracking-[-0.02em] text-ink sm:mt-5 lg:text-[34px]">{formatBRL(reserve)}</p>
                <p className="num mt-1 mb-3 text-[14.5px] text-ink-muted sm:mb-5">de {formatBRL(START.target)}</p>
                <div className="mt-auto">
                <Bar share={reserve / START.target} color={{ fill: "var(--yv-accent)", track: "var(--yv-surface-muted)" }} />
                <p className="mt-3 text-[14.5px] text-pretty text-ink-muted max-lg:hidden">{day >= 6 ? "Os R$ 700 deste mês já estão guardados." : "O depósito deste mês é no dia 6."}</p>
                </div>
              </div>
            </div>

            <div className="relative mt-[92px] max-sm:mt-[78px] lg:[@media(max-height:780px)]:mt-[76px]">
              <Perch id="month" className="inset-x-0 bottom-full" size={64} start={0.02} pace={210} follows room={30} />
              {burst ? <Confetti key={burst} className="right-[34px] bottom-full mb-9" /> : null}
              <p aria-live="polite" aria-hidden={day !== DAYS} className={cx("absolute right-[92px] bottom-full mb-3.5 max-w-[calc(100%-100px)] text-right text-[16px] leading-snug font-semibold text-ink transition-[opacity,transform] duration-500 sm:text-[18px]", day === DAYS && (burst > 0 || !pinned) ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0")}>
                {closingLine(leftOver())}
              </p>
              <div aria-hidden="true" className="flex h-[52px] overflow-hidden rounded-2xl border border-line bg-surface-muted">
                {Array.from({ length: DAYS }, (_, i) => i + 1).map((d) => (
                  <span key={d} className={cx("num relative grid min-w-0 flex-1 place-items-center whitespace-nowrap text-[13.5px] font-medium transition-colors duration-300", d === day ? "bg-accent font-semibold text-on-accent" : d < day ? "text-ink" : "text-ink-subtle", (d === 30 || (d !== 1 && d % 5 !== 0)) && "max-lg:text-transparent")}>
                    {d}
                    {HAPPENS.has(d) ? <span className={cx("absolute bottom-[7px] size-1 rounded-full transition-colors duration-300", d === day ? "bg-on-accent" : d < day ? "bg-accent" : "bg-line-strong")} /> : null}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
