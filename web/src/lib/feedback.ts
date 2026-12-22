// Short sounds and a light vibration when the reserve is created, when money moves and when a payment code is copied. Synthesized here, so there is no audio file to load.
import { readStorage } from "./storage";

export type Feedback = "created" | "deposit" | "milestone" | "withdrawal" | "copied";

/** "Sons" in the settings; on unless turned off. Stored by useStoredState as JSON. */
export const SOUNDS_KEY = "yf-sounds";
const soundsOn = () => readStorage(SOUNDS_KEY) !== "false";

type Note = { hz: number; at: number; length: number; gain: number };

const C5 = 523.25, E5 = 659.25, G5 = 783.99, C6 = 1046.5, E6 = 1318.5, G6 = 1567.98;

const SOUNDS: Record<Feedback, Note[]> = {
  // A "plim" that opens up over a soft chord.
  created: [
    { hz: C5, at: 0, length: 1.6, gain: 0.08 },
    { hz: G5, at: 0, length: 0.5, gain: 0.13 },
    { hz: C6, at: 0.1, length: 0.6, gain: 0.14 },
    { hz: E6, at: 0.2, length: 0.8, gain: 0.13 },
    { hz: G6, at: 0.32, length: 1.6, gain: 0.12 },
  ],
  // The two notes meet the coin when it lands.
  deposit: [
    { hz: G5, at: 0.5, length: 0.35, gain: 0.16 },
    { hz: C6, at: 0.6, length: 0.7, gain: 0.18 },
  ],
  milestone: [
    { hz: C5, at: 0.5, length: 0.4, gain: 0.13 },
    { hz: E5, at: 0.6, length: 0.4, gain: 0.14 },
    { hz: G5, at: 0.7, length: 0.45, gain: 0.15 },
    { hz: C6, at: 0.82, length: 1, gain: 0.17 },
    { hz: E6, at: 0.94, length: 1.1, gain: 0.08 },
  ],
  // Goes up and ends open, with the heart: using the reserve is nothing sad.
  withdrawal: [
    { hz: C5, at: 0.35, length: 0.35, gain: 0.12 },
    { hz: E5, at: 0.47, length: 0.4, gain: 0.13 },
    { hz: G5, at: 0.95, length: 0.6, gain: 0.13 },
    { hz: E6, at: 1.05, length: 1, gain: 0.12 },
  ],
  // Two quick, quiet taps: done.
  copied: [
    { hz: G5, at: 0, length: 0.14, gain: 0.09 },
    { hz: C6, at: 0.07, length: 0.32, gain: 0.1 },
  ],
};

const VIBRATIONS: Record<Feedback, number[]> = { created: [18, 70, 18, 90, 40], deposit: [0, 550, 18], milestone: [0, 550, 18, 70, 18, 70, 40], withdrawal: [0, 450, 14, 480, 18], copied: [14] };

/** A browser that has just been allowed takes a moment to start the sound. Later than this, the note would no longer match what is on screen. */
const LATEST_MS = 400;

let context: AudioContext | null = null;
const watchers = new Set<() => void>();

/** Whether the browser lets this page make sound right now. */
export const soundReady = () => context?.state === "running";
/** Hears when `soundReady` may have changed. */
export const subscribeSound = (watcher: () => void) => {
  watchers.add(watcher);
  return () => void watchers.delete(watcher);
};

/** Call it inside the click: most browsers only let sound start from one. Outside a click it is only a try, which may be refused. */
export function primeFeedback() {
  if (!soundsOn() || typeof AudioContext === "undefined") return;
  if (!context) {
    context = new AudioContext();
    context.onstatechange = () => watchers.forEach((watcher) => watcher());
  }
  if (context.state !== "running") void context.resume().catch(() => undefined);
}

export function playFeedback(kind: Feedback) {
  if (!soundsOn()) return;
  // Phones only; some browsers refuse it, and all of them before the first touch.
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(VIBRATIONS[kind]);
  const ctx = context;
  if (!ctx) return;
  const ring = () => SOUNDS[kind].forEach((note) => strike(ctx, note));
  if (ctx.state === "running") return ring();
  const asked = Date.now();
  // Refused, `resume` waits for the next click, maybe minutes away: that is too late to ring.
  void ctx.resume().then(() => Date.now() - asked < LATEST_MS && ring()).catch(() => undefined);
}

/** A soft mallet: a round tone with a faint overtone that fades first. */
function strike(ctx: AudioContext, { hz, at, length, gain }: Note) {
  const start = ctx.currentTime + at;
  for (const [ratio, level, span] of [
    [1, gain, length],
    [4, gain * 0.12, length * 0.3],
  ]) {
    const tone = ctx.createOscillator();
    const volume = ctx.createGain();
    tone.frequency.value = hz * ratio;
    volume.gain.setValueAtTime(0.0001, start);
    volume.gain.exponentialRampToValueAtTime(level, start + 0.008);
    volume.gain.exponentialRampToValueAtTime(0.0001, start + span);
    tone.connect(volume).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + span + 0.02);
  }
}
