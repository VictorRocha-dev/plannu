"use client";

import { useEffect, useRef } from "react";
import { RefreshIcon } from "@/components/icons";
import { cx } from "@/lib/cx";
import { OrganizeFiles } from "./OrganizeFiles";
import { FilesLink, ResultLink } from "./OrganizeLinks";
import { OrganizeOutput } from "./OrganizeOutput";
import { OrganizeWork } from "./OrganizeWork";
import { ORGANIZE } from "./organize-content";
import { usePlayback } from "./use-playback";
import { tell } from "./yel/director";
import { Perch } from "./yel/Perch";
import "./organize.css";

const BUTTON = "grid size-9 place-items-center rounded-full text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function Pause({ paused }: { paused: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
      {paused ? <path d="M8 5.6v12.8a1 1 0 0 0 1.5.86l10.4-6.4a1 1 0 0 0 0-1.72L9.5 4.74A1 1 0 0 0 8 5.6Z" /> : <path d="M7 5h3.2v14H7zm6.8 0H17v14h-3.2z" />}
    </svg>
  );
}

/** Three columns that play by themselves: the files, the work, the result. The open one is wide and lit. */
export function OrganizeStage() {
  const stage = useRef<HTMLDivElement>(null);
  const { beat, run, paused, still, togglePause, restart } = usePlayback(stage);
  const before = useRef(beat);

  // Yel nods on every tick of the checklist and cheers when the month is in order.
  useEffect(() => {
    if (still) return;
    const last = before.current;
    before.current = beat;
    if (beat.resolved && !last.resolved) tell("organize", { act: "cheer" });
    else if (beat.done > last.done && beat.phase === 2) tell("organize", { act: "nod" });
  }, [beat, still]);

  const open = (n: 1 | 2 | 3) => still || beat.phase === n;
  return (
    <div ref={stage} className="mt-6 lg:mt-2 xl:-mt-8">
      <div className="relative mb-3 flex justify-end lg:mb-[46px] lg:min-h-[46px]">
        {still ? null : (
          <div className="flex gap-0.5 rounded-full border border-line bg-surface p-1">
            <button type="button" className={BUTTON} onClick={togglePause} aria-label={paused ? ORGANIZE.play : ORGANIZE.pause}>
              <Pause paused={paused} />
            </button>
            <button type="button" className={BUTTON} onClick={restart} aria-label={ORGANIZE.restart}>
              <RefreshIcon aria-hidden="true" size={16} />
            </button>
          </div>
        )}
      </div>

      <div aria-hidden="true" className="lp-flow" data-phase={beat.phase} data-paused={paused} data-still={still}>
        <section className="lp-col" data-open={open(1)}>
          <h3 className="lp-cap">{ORGANIZE.columns[0]}</h3>
          <div className="lp-card" data-bare>
            <OrganizeFiles over={beat.phase > 1 && !still} />
          </div>
        </section>
        <FilesLink key={`a${run}`} moving={beat.phase === 1 && !still} />
        <section className="lp-col" data-open={open(2)}>
          <Perch id="organize" className="inset-x-6 bottom-full max-lg:hidden" size={64} start={0.5} hello="look" pace={80} />
          <h3 className="lp-cap">{ORGANIZE.columns[1]}</h3>
          <div className="lp-card">
            <OrganizeWork beat={beat} />
          </div>
        </section>
        <ResultLink key={`b${run}`} moving={beat.phase === 3 && !beat.result && !still} />
        <section className={cx("lp-col")} data-open={open(3)}>
          <h3 className="lp-cap">{ORGANIZE.columns[2]}</h3>
          <div className="lp-card">
            <OrganizeOutput beat={beat} />
          </div>
        </section>
      </div>

      <p className="mt-3 text-[13.5px] text-ink-muted">{ORGANIZE.note}</p>
    </div>
  );
}
