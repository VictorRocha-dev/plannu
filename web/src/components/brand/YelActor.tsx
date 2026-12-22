'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

import { cx } from '../../lib/cx';
import { BODY } from './Yel';
import css from './YelActor.module.css';

// The orange Yel of the logo, acting out what is going on. Keep one mounted while the scene changes: arms and eyes move from
// one pose to the next, the body answers once, and then he only breathes and blinks.

export type YelScene =
  | 'wave' /* hello */
  | 'explain' /* shows what is on the right */
  | 'think' /* works something out */
  | 'box' /* next to the money box */
  | 'grow' /* bars going up */
  | 'save' /* a coin falls in the box, 0.6 s after it starts */
  | 'withdraw' /* a bill comes out of the cash machine, 0.6 s after it starts */
  | 'care' /* hands the money over with a heart */
  | 'cheer' /* got there */
  | 'point' /* shows something with the arm up and to the side */
  | 'walk' /* arms and feet swing, for when he is on his way */
  | 'sit' /* low and relaxed, waiting */
  | 'peek' /* quiet, eyes down at what is going on */
  | 'idle'
  | 'sleep';

const ORANGE = 'var(--yv-accent)';
/** Navy in both themes: it sits on orange. */
const INK = 'var(--yv-on-accent)';
/** Props stand out from the body. */
const PROP = 'var(--yv-support)';
const PROP_DETAIL = 'var(--yv-surface)';
const stroke = { fill: 'none', strokeWidth: 3.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** One round arm from the shoulder, pointing right; each pose turns it. */
const ARM = 'M 98 94 H 128 A 9.5 9.5 0 0 1 128 113 H 98 Z';
const LEFT_ARM = 'M 34 94 H 4 A 9.5 9.5 0 0 0 4 113 H 34 Z';
/** Degrees below the horizontal. Resting arms hang along the body. */
const DOWN = 58;

type Face = 'open' | 'happy' | 'asleep';
type Mouth = 'smile' | 'grin' | 'open' | 'small';
type Act = { walk?: boolean; squat?: boolean; left?: number; right?: number; greet?: boolean; gaze?: [x: number, y: number]; eyes?: Face; mouth?: Mouth; prop?: ReactNode };

/** Money box with a slot on top. What falls in it goes behind its front. */
const Box = ({ children, catches = false }: { children?: ReactNode; catches?: boolean }) => (
  <g className={css.prop}>
    <g className={catches ? css.catch : undefined}>
      <rect x="121" y="97" width="62" height="13" rx="6.5" fill={PROP} />
    </g>
    {children}
    <g className={catches ? css.catch : undefined}>
      <path d="M 121 104 H 183 A 6.5 6.5 0 0 1 178.5 110 V 139 A 13 13 0 0 1 165.5 152 H 138.5 A 13 13 0 0 1 125.5 139 V 110 A 6.5 6.5 0 0 1 121 104 Z" fill={PROP} />
      <circle cx="152" cy="130" r="9.5" fill="none" stroke={PROP_DETAIL} strokeWidth="3" />
      <circle cx="152" cy="130" r="2.6" fill={PROP_DETAIL} />
    </g>
  </g>
);

const Coin = () => (
  <>
    <circle cx="152" cy="80" r="11.5" fill={ORANGE} />
    <circle cx="152" cy="80" r="7" fill="none" stroke={INK} strokeWidth="2" opacity="0.55" />
  </>
);

/** Bill with its center at 0,0. */
const Bill = () => (
  <>
    <rect x="-17" y="-11" width="34" height="22" rx="4" fill={ORANGE} />
    <circle r="5" fill="none" stroke={INK} strokeWidth="2" opacity="0.55" />
  </>
);

/** Centered at 0,0, about 30 wide. */
const HEART = 'M 0 14 C -19 2 -15 -14 -6 -14 C -3 -14 -1 -12 0 -9 C 1 -12 3 -14 6 -14 C 15 -14 19 2 0 14 Z';

const CashMachine = () => {
  const slot = useId();
  return (
    <g className={css.prop}>
      <rect x="126" y="50" width="62" height="102" rx="12" fill={PROP} />
      <rect x="135" y="60" width="44" height="30" rx="6" fill={PROP_DETAIL} />
      <path d={HEART} fill={ORANGE} transform="translate(157 75) scale(0.62)" />
      <rect x="135" y="102" width="44" height="6" rx="3" fill={PROP_DETAIL} />
      <clipPath id={slot}>
        <rect x="120" y="105" width="74" height="60" />
      </clipPath>
      <g clipPath={`url(#${slot})`}>
        <g className={css.bill}>
          <g transform="translate(157 117)">
            <Bill />
          </g>
        </g>
      </g>
    </g>
  );
};

const ACTS: Record<YelScene, Act> = {
  idle: {},
  point: { right: -26, gaze: [5, -2], mouth: 'grin' },
  walk: { walk: true, gaze: [5, 0], mouth: 'smile' },
  sit: { squat: true, left: 66, right: 66, mouth: 'smile' },
  peek: { gaze: [3, 5], mouth: 'small' },
  wave: { right: -52, greet: true, mouth: 'grin' },
  explain: { right: -8, gaze: [5, 0] },
  think: {
    right: -38,
    gaze: [5, -5],
    mouth: 'small',
    prop: (
      <g className={css.prop}>
        <circle cx="136" cy="46" r="3.5" fill={PROP} />
        <circle cx="145" cy="34" r="5.5" fill={PROP} />
        <rect x="146" y="-6" width="40" height="30" rx="15" fill={PROP} />
        {[157, 166, 175].map((x) => (
          <circle key={x} cx={x} cy="9" r="2.6" fill={PROP_DETAIL} />
        ))}
      </g>
    ),
  },
  box: { right: 12, gaze: [3, 1], mouth: 'grin', prop: <Box /> },
  grow: {
    right: -18,
    gaze: [5, -2],
    mouth: 'grin',
    prop: [26, 42, 62].map((height, i) => (
      <rect key={height} x={128 + i * 19} y={152 - height} width="14" height={height} rx="5" fill={i === 2 ? ORANGE : PROP} className={css.bar} style={{ animationDelay: `${0.08 + i * 0.09}s` }} />
    )),
  },
  save: {
    right: -26,
    gaze: [5, 0],
    mouth: 'open',
    prop: (
      <Box catches>
        <g className={css.coin}>
          <Coin />
        </g>
      </Box>
    ),
  },
  withdraw: { right: 4, gaze: [5, 2], mouth: 'grin', prop: <CashMachine /> },
  care: {
    right: -28,
    eyes: 'happy',
    mouth: 'grin',
    prop: (
      <>
        <g transform="translate(146 82) rotate(-12)">
          <g className={css.handed}>
            <rect x="-19" y="-12" width="38" height="24" rx="5" fill={PROP} />
            <circle r="5.5" fill="none" stroke={PROP_DETAIL} strokeWidth="2.5" />
          </g>
        </g>
        {[
          { at: 'translate(152 38)', scale: 1 },
          { at: 'translate(177 16) rotate(14)', scale: 0.55 },
        ].map(({ at, scale }, i) => (
          <g key={at} transform={`${at} scale(${scale})`}>
            <path d={HEART} fill={ORANGE} className={css.heart} style={{ animationDelay: `${0.12 + i * 0.16}s` }} />
          </g>
        ))}
      </>
    ),
  },
  cheer: {
    left: -54,
    right: -54,
    eyes: 'happy',
    mouth: 'open',
    prop: (
      <g {...stroke} strokeWidth="5" stroke={PROP}>
        {['M 30 10 L 24 1', 'M 66 2 V -9', 'M 102 10 L 108 1'].map((d) => (
          <path key={d} d={d} className={css.spark} />
        ))}
      </g>
    ),
  },
  sleep: { eyes: 'asleep', mouth: 'small' },
};

const MOUTHS: Record<Mouth, ReactNode> = {
  smile: <path d="M 60 112 C 65 117 72 117 78 112" {...stroke} stroke={INK} />,
  grin: <path d="M 58 111 C 64 119 74 119 80 111" {...stroke} stroke={INK} />,
  open: <path d="M 59 110 H 79 C 79 123 59 123 59 110 Z" fill={INK} stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />,
  small: <path d="M 64 113 C 67 115.5 71 115.5 74 113" {...stroke} stroke={INK} />,
};

function Eyes({ look }: { look: Face }) {
  if (look === 'happy') return <path d="M 46 95 C 48 86 58 86 60 95 M 77 95 C 79 86 89 86 91 95" {...stroke} strokeWidth="4" stroke={INK} />;
  if (look === 'asleep') return <path d="M 46 93 C 49 98 57 98 60 93 M 77 93 C 80 98 88 98 91 93" {...stroke} strokeWidth="4" stroke={INK} />;
  return (
    <g className={css.lids} fill={INK}>
      <rect x="48" y="81" width="10" height="21" rx="5" />
      <rect x="79" y="81" width="10" height="21" rx="5" />
    </g>
  );
}

const EASE = 'cubic-bezier(0.3, 0, 0.2, 1)';
/** Press down, stretch a little, settle. */
const NOD: Keyframe[] = [
  { transform: 'none', easing: EASE },
  { transform: 'scale(1.035, 0.955)', offset: 0.28, easing: EASE },
  { transform: 'translateY(-2px) scale(0.988, 1.018)', offset: 0.62, easing: EASE },
  { transform: 'none' },
];
const JUMP: Keyframe[] = [
  { transform: 'none', easing: EASE },
  { transform: 'scale(1.06, 0.92)', offset: 0.18, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
  { transform: 'translateY(-15px) scale(0.975, 1.035)', offset: 0.46, easing: 'cubic-bezier(0.6, 0, 0.8, 0.5)' },
  { transform: 'scale(1.05, 0.94)', offset: 0.7, easing: EASE },
  { transform: 'scale(0.992, 1.01)', offset: 0.86, easing: EASE },
  { transform: 'none' },
];

const BOX = { x: -24, y: -16, width: 214, height: 176 };

/** Every scene takes the same box, so changing it never moves the layout. Decorative. */
export function YelActor({ scene, size = 160, className, look }: { scene: YelScene; /** Height in px. */ size?: number; className?: string; /** Where the eyes go, overriding the pose's own (x, y in the face's units, about -6 to 6). */ look?: [x: number, y: number] }) {
  const figure = useRef<SVGGElement>(null);
  const shadow = useRef<SVGEllipseElement>(null);
  const last = useRef<YelScene | null>(null);
  const { left = DOWN, right = DOWN, greet, walk, squat, gaze: poseGaze = [0, 0], eyes = 'open', mouth = 'smile', prop } = ACTS[scene];
  const gaze = look ?? poseGaze;

  useEffect(() => {
    const first = last.current === null;
    if (last.current === scene) return;
    last.current = scene;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const jumps = scene === 'cheer';
    // Nothing moves by itself when a page opens, except hello and the good news.
    if (first && !jumps && scene !== 'wave' && scene !== 'care') return;
    figure.current?.animate(jumps ? JUMP : NOD, { duration: jumps ? 900 : 620 });
    if (jumps) shadow.current?.animate([{ transform: 'none' }, { transform: 'scaleX(0.72)', opacity: 0.06, offset: 0.46 }, { transform: 'none' }], { duration: 900, easing: 'ease-in-out' });
  }, [scene]);

  return (
    <svg viewBox={`${BOX.x} ${BOX.y} ${BOX.width} ${BOX.height}`} height={size} width={Math.round((size * BOX.width) / BOX.height)} aria-hidden="true" className={cx('shrink-0 overflow-visible', css.yel, className)}>
      <ellipse ref={shadow} cx="66" cy="154" rx="46" ry="4.5" fill={INK} opacity="0.12" className={css.shadow} />
      <g ref={figure} className={css.figure} style={squat ? { transform: 'scale(1.04, 0.9)' } : undefined}>
        <g className={cx(css.breath, walk && css.walking)}>
          <g className={walk ? css.swingLeft : undefined}>
            <path d={LEFT_ARM} fill={ORANGE} className={cx(css.arm, css.left)} style={{ transform: `rotate(${-left}deg)` }} />
          </g>
          <g key={greet ? 'greet' : 'still'} className={greet ? css.greet : walk ? css.swingRight : undefined}>
            <path d={ARM} fill={ORANGE} className={cx(css.arm, css.right)} style={{ transform: `rotate(${right}deg)` }} />
          </g>
          <path d={BODY} fill={ORANGE} />
          <rect x="39" y="138" width="19" height="15" rx="8" fill={ORANGE} className={walk ? css.stepLeft : undefined} />
          <rect x="80" y="138" width="19" height="15" rx="8" fill={ORANGE} className={walk ? css.stepRight : undefined} />
          <g className={css.gaze} style={{ transform: `translate(${gaze[0]}px, ${gaze[1]}px)` }}>
            <Eyes look={eyes} />
            {MOUTHS[mouth]}
          </g>
        </g>
      </g>
      {/* A new scene brings its props in. */}
      <g key={scene}>{prop}</g>
    </svg>
  );
}
