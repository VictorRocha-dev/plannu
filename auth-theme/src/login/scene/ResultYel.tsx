import { useEffect, useRef, useState } from "react";
import { YelActor, type YelScene } from "@/components/brand/YelActor";
import { useHidden } from "./useHidden";

// Yel of the result pages (check your e-mail, link used or expired, errors, info), drawn by the app's own YelActor so he is the same
// Yel of the budget, reserve and investments flows. He plays a short sequence with a still pause between the acts, and never stops
// being friendly: a problem is a puzzled and kind Yel, not an alarm. Reduced motion gets one still pose.

export type ResultTone = "waiting" | "problem" | "success";

type Act = { scene: YelScene; ms: number };

const SEQUENCE: Record<ResultTone, Act[]> = {
  waiting: [
    { scene: "wave", ms: 3200 },
    { scene: "idle", ms: 3200 },
    { scene: "think", ms: 4400 },
    { scene: "idle", ms: 2800 },
  ],
  problem: [
    { scene: "think", ms: 4600 },
    { scene: "idle", ms: 2800 },
    { scene: "wave", ms: 3200 },
    { scene: "idle", ms: 3200 },
  ],
  success: [
    { scene: "cheer", ms: 2800 },
    { scene: "idle", ms: 3600 },
    { scene: "wave", ms: 3200 },
    { scene: "idle", ms: 3600 },
  ],
};

const PROP_FADE_MS = 380;

const STILL: Record<ResultTone, YelScene> = { waiting: "wave", problem: "think", success: "cheer" };

export function ResultYel({ tone }: { tone: ResultTone }) {
  const hidden = useHidden();
  const [reduced] = useState(() => matchMedia("(prefers-reduced-motion: reduce)").matches);
  const [step, setStep] = useState(0);
  // The last moment of an act: the prop fades out first, so it never vanishes between two scenes.
  const [leaving, setLeaving] = useState(false);
  const sequence = SEQUENCE[tone];
  const current = useRef(step);
  current.current = step;

  useEffect(() => {
    if (reduced || hidden) return;
    setLeaving(false);
    const ms = sequence[current.current % sequence.length].ms;
    const fade = window.setTimeout(() => setLeaving(true), ms - PROP_FADE_MS);
    const next = window.setTimeout(() => {
      setLeaving(false);
      setStep((current.current + 1) % sequence.length);
    }, ms);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(next);
    };
  }, [step, hidden, reduced, sequence]);

  const scene = reduced ? STILL[tone] : sequence[step % sequence.length].scene;
  return (
    <div className="scn-result flex justify-center" data-paused={hidden} data-leaving={leaving} aria-hidden="true">
      {/* The actor's box leaves room for his props on the right: shift it so Yel himself sits in the middle. */}
      <YelActor scene={scene} size={150} className="translate-x-[8%]" />
    </div>
  );
}
