"use client";

import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import { BODY } from "@/components/brand/Yel";
import { cx } from "@/lib/cx";
import { cast, holds, perform, placeOf, register, subscribe, type Act } from "./director";
import { CYCLE, draw, HEIGHT, REST, type Parts, type Pose } from "./rig";
import { standing, stroll } from "./stroll";

type Props = {
  id: string;
  /** Where the edge is: an absolute strip whose bottom lies on it (`bottom-full` of a card, for example). */
  className: string;
  /** Yel's height in pixels. */
  size?: number;
  /** Where he shows up, 0 to 1. */
  start?: number;
  /** What he does on arrival. */
  hello?: Act;
  /** Between two orders he takes a walk of his own. */
  wanders?: boolean;
  /** He keeps up with orders on narrow edges too. */
  follows?: boolean;
  /** Fastest walk, in pixels per second. */
  pace?: number;
};

const ORANGE = "var(--yv-accent)";
const INK = "var(--yv-on-accent)";
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** An edge of the page Yel can walk on. He comes up from behind it and lives inside it, so the page carries him as it scrolls. */
export function Perch({ id, className, size = 72, start = 0.5, hello, wanders = false, follows = false, pace = 105 }: Props) {
  const strip = useRef<HTMLDivElement>(null);
  const here = useSyncExternalStore(subscribe, () => holds(id), () => false);

  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const visible = () => {
      const box = el.getBoundingClientRect();
      if (!box.width || box.bottom <= 0 || box.top >= innerHeight) return "no" as const;
      return box.top >= 60 && box.bottom <= innerHeight - 12 ? ("yes" as const) : ("partly" as const);
    };
    const middle = () => el.getBoundingClientRect().bottom;
    const leave = register(id, { visible, middle });
    let frame = 0;
    const check = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        cast();
      });
    };
    check();
    window.addEventListener("scroll", check, { passive: true });
    window.addEventListener("resize", check);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", check);
      window.removeEventListener("resize", check);
      leave();
    };
  }, [id]);

  return (
    <div ref={strip} aria-hidden="true" data-perch={id} className={cx("lp-perch pointer-events-none absolute", className)} style={{ height: size * 1.3 }}>
      {here ? <Walker strip={strip} id={id} size={size} start={start} hello={hello} wanders={wanders} follows={follows} pace={pace} /> : null}
    </div>
  );
}

const LENGTH: Record<Act, number> = { wave: 1.9, nod: 0.7, cheer: 1.5, look: 1.6 };

function Walker({ strip, id, size, start, hello, wanders, follows, pace }: Omit<Props, "className"> & { strip: RefObject<HTMLDivElement | null>; size: number; start: number; pace: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const k = size / HEIGHT;

  useEffect(() => {
    const el = holder.current;
    const edge = strip.current;
    if (!el || !edge) return;
    const part = (name: keyof Parts) => el.querySelector<SVGGElement>(`[data-part=${name}]`);
    const parts: Parts = { figure: part("figure"), body: part("body"), face: part("face"), eyes: part("eyes"), leftArm: part("leftArm"), rightArm: part("rightArm"), leftFoot: part("leftFoot"), rightFoot: part("rightFoot") };
    let width = edge.clientWidth;
    // On a phone he stays where he shows up.
    const roams = () => width > 280 && (follows || innerWidth >= 640);
    const place = (fraction: number) => clamp(fraction * width, size * 0.55, Math.max(size * 0.55, width - size * 0.55));
    let goal = roams() ? (placeOf(id) ?? start) : start;
    let state = standing(place(goal));
    const pose: Pose = { ...REST };
    const put = () => {
      el.style.transform = `translate3d(${(state.x - 86 * k).toFixed(2)}px, 0, 0)`;
    };

    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (hello === "wave") pose.right = -48;
      put();
      draw(parts, state, pose, 0, 1);
      return;
    }

    let act: { name: Act; at: number } | null = null;
    let pending: Act | null = hello ?? null;
    let gait = 0;
    /** From 0 (behind the edge) to 1 (standing on it), with the speed of a spring. */
    let risen = 0;
    let rising = 0;
    let time = 0;
    let last = 0;
    let frame = 0;
    let nextWalk = 4.5;
    let nextBlink = 1.6;
    let hovered: Element | null = null;

    const quit = perform(({ to, act: wanted }) => {
      if (to !== undefined && roams()) goal = to;
      if (wanted) pending = wanted;
    });

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
      last = now;
      time += dt;
      const ease = (value: number, to: number, speed: number) => value + (to - value) * (1 - Math.exp(-speed * dt));

      // Up from behind the edge, with one small overshoot.
      rising += ((1 - risen) * 130 - rising * 15) * dt;
      risen += rising * dt;

      if (wanders && roams() && time > nextWalk && !act) {
        const far = 0.18 + Math.random() * 0.3;
        goal = goal + far > 0.94 || (goal - far > 0.06 && Math.random() < 0.5) ? goal - far : goal + far;
        nextWalk = time + 5 + Math.random() * 4;
      }
      const before = state;
      state = stroll(state, risen > 0.9 ? place(goal) : state.x, dt, { max: pace, accel: pace * 2.6, cycle: CYCLE * k });
      const walking = Math.abs(state.v) > 4;
      gait = ease(gait, walking ? 1 : 0, 14);

      // A gesture waits until he stands still.
      if (pending && !walking && state.x === before.x && risen > 0.97 && !act) {
        act = { name: pending, at: time };
        pending = null;
      }
      const t = act ? (time - act.at) / LENGTH[act.name] : 0;
      if (act && t >= 1) act = null;
      const name = act?.name;

      let lookX = 0;
      let lookY = 0;
      if (hovered?.isConnected) {
        const him = el.getBoundingClientRect();
        const it = hovered.getBoundingClientRect();
        const dx = it.left + it.width / 2 - (him.left + him.width / 2);
        const dy = it.top + it.height / 2 - (him.top + him.height / 2);
        const far = Math.hypot(dx, dy) || 1;
        lookX = (dx / far) * 8;
        lookY = (dy / far) * 6;
      } else if (name === "look") lookY = 6;
      const cheering = name === "cheer";
      const wave = name === "wave" ? -46 + Math.sin((time - (act?.at ?? 0)) * 11) * 13 : null;
      pose.right = ease(pose.right, cheering ? -52 : (wave ?? REST.right), 13);
      pose.left = ease(pose.left, cheering ? -52 : REST.left, 13);
      pose.lookX = ease(pose.lookX, lookX, 9);
      pose.lookY = ease(pose.lookY, lookY, 9);
      pose.up = (risen - 1) * (HEIGHT + 20) + (cheering ? Math.abs(Math.sin(t * Math.PI * 2)) * 20 : 0);
      pose.squash = Math.sin(time * 1.35) * 0.009 + (name === "nod" ? Math.sin(t * Math.PI * 2) * 0.055 : 0) + (cheering ? Math.cos(t * Math.PI * 4) * 0.035 : 0);

      const sinceBlink = time - nextBlink;
      if (sinceBlink > 0.16) nextBlink = time + 2.4 + Math.random() * 3.5;
      const blink = sinceBlink > 0 && sinceBlink <= 0.16 ? Math.max(0.08, Math.abs(1 - (sinceBlink / 0.16) * 2)) : 1;
      put();
      draw(parts, state, pose, gait, blink);
    };

    // The main buttons catch his eye.
    const over = (event: PointerEvent) => {
      hovered = (event.target as Element | null)?.closest?.("[data-cta=prices], [data-cta=cloud], [data-yel-look]") ?? null;
    };
    const resize = new ResizeObserver(() => {
      if (edge.clientWidth === width) return;
      const share = state.x / width;
      width = edge.clientWidth;
      state = { ...state, x: place(share), v: 0 };
    });
    const visibility = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (!document.hidden) frame = requestAnimationFrame(tick);
    };
    put();
    draw(parts, state, { ...pose, up: -(HEIGHT + 20) }, 0, 1);
    visibility();
    resize.observe(edge);
    document.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      document.removeEventListener("pointerover", over);
      document.removeEventListener("visibilitychange", visibility);
      quit();
    };
  }, [strip, id, size, start, hello, wanders, follows, pace, k]);

  return (
    <div ref={holder} data-yel="" className="absolute bottom-0 left-0 will-change-transform">
      <svg viewBox="-20 -24 172 177" width={172 * k} height={177 * k} className="block overflow-visible">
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
              <g data-part="eyes">
                <rect x="48" y="81" width="10" height="21" rx="5" />
                <rect x="79" y="81" width="10" height="21" rx="5" />
              </g>
              <path d="M 60 112 C 65 117 72 117 78 112" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
