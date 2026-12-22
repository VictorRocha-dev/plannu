"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { beatAt, FINISHED, LENGTH, sameBeat, type Beat } from "./organize-timeline";

/**
 * Plays the script while the stage is near the screen and the tab is visible, and loops it. Without motion (or before it starts,
 * and without JavaScript) it shows the finished state. Only a change of beat renders; the clock itself lives in a ref.
 */
export function usePlayback(stage: RefObject<HTMLElement | null>) {
  const [beat, setBeat] = useState<Beat>(FINISHED);
  /** Counts the starts, so what is keyed to it begins again from its first frame. */
  const [run, setRun] = useState(0);
  const [paused, setPaused] = useState(false);
  const [near, setNear] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [still, setStill] = useState(true);
  const clock = useRef(0);
  const started = useRef(false);
  const current = useRef(FINISHED);

  useEffect(() => {
    const query = matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setStill(query.matches);
    sync();
    query.addEventListener("change", sync);
    const visibility = () => setHidden(document.hidden);
    visibility();
    document.addEventListener("visibilitychange", visibility);
    return () => {
      query.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, []);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    // A little before it shows, so the swap from the finished state to the first frame happens out of sight.
    const watch = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "0px 0px 240px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [stage]);

  const show = useCallback((next: Beat) => {
    if (sameBeat(current.current, next)) return;
    current.current = next;
    setBeat(next);
  }, []);

  const playing = !still && near && !paused && !hidden;
  useEffect(() => {
    if (still) {
      show(FINISHED);
      return;
    }
    if (!started.current && near) {
      started.current = true;
      clock.current = 0;
      show(beatAt(0));
      setRun((n) => n + 1);
    }
    if (!playing || !started.current) return;
    let frame = 0;
    let last = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      // A frame never counts for more than a small step, so coming back to the tab does not skip the scene.
      clock.current += Math.min(64, last ? now - last : 16);
      last = now;
      if (clock.current >= LENGTH) {
        clock.current = 0;
        setRun((n) => n + 1);
      }
      show(beatAt(clock.current));
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, still, near, show]);

  const restart = useCallback(() => {
    clock.current = 0;
    started.current = true;
    show(beatAt(0));
    setRun((n) => n + 1);
    setPaused(false);
  }, [show]);

  return { beat, run, paused, still, togglePause: () => setPaused((p) => !p), restart };
}
