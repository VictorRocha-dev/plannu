'use client';

import { useEffect, useState } from 'react';

import { cx } from '../../lib/cx';
import { YelActor } from './YelActor';
import { CYCLES, nextBeat, STILL, type YelSceneVariant } from './yel-scene-cycles';

export type { YelSceneVariant } from './yel-scene-cycles';

/**
 * Yel in a loop, for the moments that deserve a face: `success` (celebrates), `waiting` (a coin into the box while something
 * is confirmed), `error` (thinks it over and waves, light and kind)
 * and `goodbye` (waves and rests). Built on YelActor, so it moves like in the wizards.
 * The loop stops while the tab is hidden and, with reduced motion, it is a still picture. Decorative.
 */
export function YelScene({ variant, size = 180, className }: { variant: YelSceneVariant; size?: number; className?: string }) {
  // Tied to its variant, so changing variant starts from the first beat without a reset inside the effect.
  const [at, setAt] = useState({ variant, index: 0 });
  const index = at.variant === variant ? at.index : 0;
  const beats = CYCLES[variant];

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let current = 0;
    const schedule = () => {
      timer = setTimeout(() => {
        current = nextBeat(variant, current);
        setAt({ variant, index: current });
        schedule();
      }, CYCLES[variant][current].ms);
    };
    const onVisibility = () => {
      clearTimeout(timer);
      if (!document.hidden) schedule();
    };
    if (!document.hidden) schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [variant]);

  const pose = beats[index]?.pose ?? STILL[variant];
  return <YelActor scene={pose} size={size} className={cx(className)} />;
}
