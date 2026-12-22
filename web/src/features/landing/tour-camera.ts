// The camera of the tour, apart from React so it can be tested. It films real screens of the app, all of them 1440 by 900, through
// a window of the same shape: a shot is the part of the screen that fills the window. Everything comes out as percentages and a
// scale, so nothing has to be measured in the page.

export const SCREEN = { width: 1440, height: 900 };

/** The left and top corner of what the camera sees, and how wide it is. The height follows from the shape of the window. */
export type Shot = { x: number; y: number; w: number };

/** The whole screen. */
export const WIDE: Shot = { x: 0, y: 0, w: SCREEN.width };

/** The screens are laid out this many times larger than the window and only ever scaled down, so they stay sharp up close. */
export const MAX_ZOOM = 2;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const between = (value: number, from: number, to: number) => clamp01((value - from) / (to - from));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (a: Shot, b: Shot, t: number): Shot => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), w: lerp(a.w, b.w, t) });

/** When the camera moves, as parts of a chapter: into the first shot, on to the second, and back out. It rests in between. */
const IN = [0.04, 0.32] as const;
const PAN = [0.42, 0.66] as const;
const OUT = [0.82, 1] as const;

/** Which chapter a progress falls in, and how far into it. */
export function chapterAt(progress: number, count: number): { index: number; t: number } {
  const at = clamp01(progress) * count;
  const index = Math.min(count - 1, Math.floor(at));
  return { index, t: at - index };
}

/**
 * What the camera sees in a chapter: the whole screen, a move into the first shot, one to the second, and back out. The tour
 * opens already close to its first subject and ends close to the last one.
 */
export function shotAt(progress: number, chapters: readonly (readonly [Shot, Shot])[]): Shot {
  const { index, t } = chapterAt(progress, chapters.length);
  const [first, second] = chapters[index];
  if (t < PAN[0]) return index === 0 ? first : mix(WIDE, first, ease(between(t, ...IN)));
  if (t < OUT[0]) return mix(first, second, ease(between(t, ...PAN)));
  return index === chapters.length - 1 ? second : mix(second, WIDE, ease(between(t, ...OUT)));
}

/** The transform of the layer with the screens (`MAX_ZOOM` times the window, origin at its corner) that shows `shot`. */
export function transformOf(shot: Shot): string {
  const scale = SCREEN.width / shot.w / MAX_ZOOM;
  const x = (-shot.x / SCREEN.width) * scale * 100;
  const y = (-shot.y / SCREEN.height) * scale * 100;
  return `translate3d(${x.toFixed(3)}%, ${y.toFixed(3)}%, 0) scale(${scale.toFixed(4)})`;
}

/** Each screen replaces the one before while the camera is wide: quickly, so with the same menu on both it reads as a click in it. */
export function screenOpacity(progress: number, index: number, count: number): number {
  if (index === 0) return 1;
  return between(clamp01(progress) * count, index - 0.008, index + 0.008);
}

/** The text beside a chapter arrives and leaves with the camera, on the same curve. The first one opens the tour and the last one closes it. */
export function captionAt(progress: number, index: number, count: number): { opacity: number; y: number } {
  const t = clamp01(progress) * count - index;
  const enter = index === 0 ? 1 : ease(between(t, ...IN));
  const leave = index === count - 1 ? 0 : ease(between(t, ...OUT));
  return { opacity: enter * (1 - leave), y: (1 - enter) * 64 - leave * 64 };
}
