import type { YelScene as Pose } from "./YelActor";

// The loops of <YelScene/>: which pose Yel takes and for how long (ms), then it starts over. Every loop ends in a calm
// pose that lasts longer than the reaction before it, so there is a natural pause and no jump when it restarts.

export type YelSceneVariant = "success" | "waiting" | "error" | "goodbye";

export type Beat = { pose: Pose; ms: number };

export const CYCLES: Record<YelSceneVariant, Beat[]> = {
  // Jumps with joy, rests, hands the money over with a heart, rests.
  success: [
    { pose: "cheer", ms: 2400 },
    { pose: "idle", ms: 2200 },
    { pose: "care", ms: 2800 },
    { pose: "idle", ms: 2400 },
  ],
  // A coin goes into the box while the payment is confirmed.
  waiting: [
    { pose: "save", ms: 2800 },
    { pose: "idle", ms: 2200 },
  ],
  // Thinking it over, nothing alarming: he waves hello at the end, as if saying it is fine.
  error: [
    { pose: "think", ms: 3200 },
    { pose: "idle", ms: 1800 },
    { pose: "wave", ms: 2800 },
    { pose: "idle", ms: 2400 },
  ],
  // Waves and rests: see you around.
  goodbye: [
    { pose: "wave", ms: 2800 },
    { pose: "idle", ms: 3200 },
  ],
};

/** The picture shown when nothing moves (reduced motion), and the first frame of the loop. */
export const STILL: Record<YelSceneVariant, Pose> = { success: "cheer", waiting: "save", error: "think", goodbye: "wave" };

/** The beat after `index`, wrapping around. */
export const nextBeat = (variant: YelSceneVariant, index: number) => (index + 1) % CYCLES[variant].length;
