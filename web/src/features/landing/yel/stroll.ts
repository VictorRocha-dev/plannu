// How Yel gets from one place to another on an edge, apart from the page so it can be tested. Somebody says where he should be;
// this decides how: he turns first, speeds up, slows down before arriving, and never goes faster than his legs.
// Distances are pixels, times seconds.

export type Stroll = {
  x: number;
  /** Signed speed. */
  v: number;
  /** Where he faces, from -1 (left) to 1 (right); 0 is the visitor. */
  heading: number;
  /** Turns of the walk so far. It only grows with the distance, so a foot on the ground never slides. */
  phase: number;
};

export type Gait = { max: number; accel: number; /** Distance of one whole cycle, two steps. */ cycle: number };

/** One frame never counts for more than this, so a tab that comes back does not make him leap. */
export const MAX_DT = 1 / 24;
const TURN = 9;
const NEAR = 0.6;

export const standing = (x: number): Stroll => ({ x, v: 0, heading: 0, phase: 0 });

const towards = (value: number, goal: number, most: number) => value + Math.max(-most, Math.min(most, goal - value));

export function stroll(state: Stroll, target: number, elapsed: number, gait: Gait): Stroll {
  const dt = Math.min(MAX_DT, Math.max(0, elapsed));
  const away = target - state.x;
  const direction = Math.sign(away);
  const moving = Math.abs(state.v) > 1;
  if (Math.abs(away) < NEAR && Math.abs(state.v) < 14) {
    return { ...state, x: target, v: 0, heading: towards(state.heading, 0, dt * TURN * 0.45) };
  }
  // Going the wrong way, or still facing it: stop, turn, and only then walk.
  const turned = state.heading * direction > 0.65;
  const backwards = moving && Math.sign(state.v) !== direction;
  const wanted = turned && !backwards ? direction * Math.min(gait.max, Math.sqrt(2 * gait.accel * 0.8 * Math.abs(away))) : 0;
  const v = towards(state.v, wanted, gait.accel * (wanted === 0 ? 2.2 : 1) * dt);
  const heading = towards(state.heading, backwards ? Math.sign(state.v) : direction, dt * TURN);
  let step = v * dt;
  if (Math.sign(step) === direction && Math.abs(step) > Math.abs(away)) step = away;
  return { x: state.x + step, v, heading, phase: state.phase + Math.abs(step) / gait.cycle };
}

export type Foot = { /** Forward of its rest place, in units of half a step (-1 to 1). */ x: number; /** Off the ground, 0 to 1. */ lift: number };

/** Half of the cycle on the ground, going back as fast as the body goes forward; the other half in the air, coming forward. */
export function foot(phase: number): Foot {
  const t = phase - Math.floor(phase);
  if (t < 0.5) return { x: 1 - 4 * t, lift: 0 };
  const s = (t - 0.5) * 2;
  return { x: -Math.cos(Math.PI * s), lift: Math.sin(Math.PI * s) };
}
