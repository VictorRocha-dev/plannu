import { foot, type Stroll } from "./stroll";

// Puts Yel's parts where a moment of his life asks. Units are the ones of the drawing (Yel.tsx): 136 tall, feet at 153.

export type Parts = Record<"figure" | "body" | "face" | "eyes" | "leftArm" | "rightArm" | "leftFoot" | "rightFoot" | "calm" | "glad", SVGGElement | null>;
export type Pose = {
  /** Degrees below the horizontal. */
  left: number;
  right: number;
  lookX: number;
  lookY: number;
  /** Up from the edge, in units. */
  up: number;
  squash: number;
  /** From 0 (his usual face) to 1 (happy eyes and an open smile). */
  joy: number;
};

export const HEIGHT = 136;
/** Half of a step, in units. */
const REACH = 13;
/** Distance of a whole walk cycle in units: each foot covers two reaches on the ground, half a cycle each. */
export const CYCLE = REACH * 4;

export const REST: Pose = { left: 58, right: 58, lookX: 0, lookY: 0, up: 0, squash: 0, joy: 0 };

const n = (value: number) => value.toFixed(2);

export function draw(parts: Parts, s: Stroll, pose: Pose, pace: number, blink: number) {
  const set = (part: keyof Parts, transform: string) => parts[part]?.setAttribute("transform", transform);
  const way = Math.sign(s.v) || 1;
  // `pace` goes from 0 (standing) to 1 (walking), so a stop settles the feet instead of freezing them in the air.
  const step = (phase: number) => {
    const { x, lift } = foot(phase);
    return `translate(${n(x * REACH * way * pace)} ${n(-lift * 7 * pace)})`;
  };
  const swing = Math.sin(s.phase * Math.PI * 2) * 17 * pace;
  const bob = -Math.abs(Math.sin(s.phase * Math.PI * 2)) * 3.2 * pace;
  const lean = way * pace * 3.6;
  set("figure", `translate(0 ${n(-pose.up)})`);
  set("body", `translate(66 ${n(150 + bob)}) rotate(${n(lean + Math.sin(s.phase * Math.PI * 2) * 1.3 * pace)}) scale(${n(1 + pose.squash * 0.6)} ${n(1 - pose.squash)}) translate(-66 -150)`);
  set("leftFoot", step(s.phase));
  set("rightFoot", step(s.phase + 0.5));
  set("leftArm", `rotate(${n(-pose.left + swing)} 28 104)`);
  set("rightArm", `rotate(${n(pose.right + swing)} 104 104)`);
  // He faces where he goes: the face slides to that side of the round body.
  set("face", `translate(${n(s.heading * 10 + pose.lookX * (1 - Math.abs(s.heading) * 0.6))} ${n(pose.lookY)})`);
  set("eyes", `translate(0 ${n(91.5 * (1 - blink))}) scale(1 ${n(blink)})`);
  // The usual face fades into the happy one; only the face that shows is drawn at all.
  parts.calm?.setAttribute("opacity", n(1 - pose.joy));
  parts.glad?.setAttribute("opacity", n(pose.joy));
}
