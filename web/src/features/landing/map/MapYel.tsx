"use client";

import { useEffect, useRef } from "react";
import { BODY } from "@/components/brand/Yel";
import { draw, HEIGHT, REST, type Parts, type Pose } from "../yel/rig";
import { HOP, leaping } from "../yel/jump";
import { standing } from "../yel/stroll";

const ORANGE = "var(--yv-accent)";
const INK = "var(--yv-on-accent)";

type Props = {
  /** Where his feet are, in the pixels of the map. */
  x: number;
  y: number;
  /** His height in pixels. */
  px: number;
  /** Which way his face turns: the direction of the island on the screen, from -1 to 1 on each axis. */
  toward: readonly [number, number];
  /** Grows by one each time the island changes: he gives a small hop. */
  hops: number;
  /** The director has given him to the map. */
  shown: boolean;
};

const ease = (value: number, to: number, speed: number, dt: number) => value + (to - value) * (1 - Math.exp(-speed * dt));

/**
 * Yel on the slab, standing and facing the visitor: he breathes, blinks, turns his face to the chosen island and hops a little
 * when it changes. His parts are the ones of the Perch, moved by the same rig. The loop runs only while he is on screen and the
 * tab is visible; with reduced motion he just stands and looks.
 */
export function MapYel({ x, y, px, toward, hops, shown }: Props) {
  const root = useRef<SVGGElement>(null);
  const aim = useRef({ toward, hops });
  const k = px / HEIGHT;

  useEffect(() => {
    aim.current = { toward, hops };
  }, [toward, hops]);

  useEffect(() => {
    const el = root.current;
    const svg = el?.ownerSVGElement;
    if (!el || !svg) return;
    const part = (name: keyof Parts) => el.querySelector<SVGGElement>(`[data-part=${name}]`);
    const parts: Parts = { figure: part("figure"), body: part("body"), face: part("face"), eyes: part("eyes"), calm: part("calm"), glad: part("glad"), leftArm: part("leftArm"), rightArm: part("rightArm"), leftFoot: part("leftFoot"), rightFoot: part("rightFoot") };
    const pose: Pose = { ...REST };
    const state = standing(0);
    const gaze = () => {
      pose.lookX = aim.current.toward[0] * 8;
      pose.lookY = aim.current.toward[1] * 6;
    };

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      gaze();
      draw(parts, state, pose, 0, 1);
      return;
    }

    let frame = 0;
    let last = 0;
    let time = 0;
    let hopFrom = -1;
    let seenHops = aim.current.hops;
    let nextBlink = 1.8;
    let onScreen = false;

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      time += dt;
      const { toward: dir, hops: count } = aim.current;
      if (count !== seenHops) {
        seenHops = count;
        hopFrom = time;
      }
      pose.lookX = ease(pose.lookX, dir[0] * 8, 7, dt);
      pose.lookY = ease(pose.lookY, dir[1] * 6, 7, dt);
      // The same small hop the Perch gives a happy Yel: crouch, push, flight, landing.
      const jump = hopFrom < 0 ? null : leaping(HOP, time - hopFrom);
      pose.up = jump?.up ?? 0;
      pose.squash = Math.sin(time * 1.35) * 0.009 + (jump?.squash ?? 0);
      const since = time - nextBlink;
      if (since > 0.16) nextBlink = time + 2.4 + Math.random() * 3.5;
      const blink = since > 0 && since <= 0.16 ? Math.max(0.08, Math.abs(1 - (since / 0.16) * 2)) : 1;
      draw(parts, state, pose, 0, blink);
    };
    const run = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (onScreen && !document.hidden) frame = requestAnimationFrame(tick);
    };
    gaze();
    draw(parts, state, pose, 0, 1);
    const watch = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      run();
    });
    watch.observe(svg);
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      document.removeEventListener("visibilitychange", run);
    };
  }, []);

  return (
    <g transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`} data-yel="map">
      <g ref={root} className="map-yel" data-shown={shown} transform={`scale(${k.toFixed(4)}) translate(-66.5 -153)`}>
        <g data-part="figure">
          <g data-part="leftFoot">
            <rect x="39" y="138" width="19" height="15" rx="7.5" fill={ORANGE} />
          </g>
          <g data-part="rightFoot">
            <rect x="80" y="138" width="19" height="15" rx="7.5" fill={ORANGE} />
          </g>
          <g data-part="body">
            <g data-part="leftArm">
              <path d="M 34 94 H 4 A 9.5 9.5 0 0 0 4 113 H 34 Z" fill={ORANGE} />
            </g>
            <g data-part="rightArm">
              <path d="M 98 94 H 128 A 9.5 9.5 0 0 1 128 113 H 98 Z" fill={ORANGE} />
            </g>
            <path d={BODY} fill={ORANGE} />
            <g data-part="face" fill={INK}>
              <g data-part="calm">
                <g data-part="eyes">
                  <rect x="48" y="81" width="10" height="21" rx="5" />
                  <rect x="79" y="81" width="10" height="21" rx="5" />
                </g>
                <path d="M 60 112 C 65 117 72 117 78 112" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
              </g>
              <g data-part="glad" opacity="0">
                <path d="M 45 98 Q 53 82 61 98 M 76 98 Q 84 82 92 98" fill="none" stroke={INK} strokeWidth="4.4" strokeLinecap="round" />
                <path d="M 54 106 C 56 126 82 126 84 106 Q 69 109 54 106 Z" />
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}
