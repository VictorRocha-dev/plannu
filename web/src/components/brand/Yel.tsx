import { cx } from '../../lib/cx';

// Yel, the Yelvo mascot. Paths copied from Yelvo-System/brand/mascot/*.svg: keep the silhouette as is.

export type YelPose = 'wave' | 'attentive';

// Neutral version: the app keeps color for meaning only.
const BODY_FILL = 'var(--yv-border-strong)';
const FACE = 'var(--yv-text)';
const SPARK = 'var(--yv-text-subtle)';

export const BODY = 'M 37 63 C 31 51 31 27 40 22 C 48 18 57 37 64 39 C 72 36 82 18 90 23 C 100 28 94 50 94 60 C 111 72 118 96 115 120 C 113 139 100 148 66 148 C 34 148 20 140 18 121 C 15 97 23 76 37 63 Z';
const LEFT_ARM = 'M 23 92 C 7 85 3 93 9 102 L 23 110 Z';
const RIGHT_ARM = 'M 109 94 C 123 83 131 91 124 101 L 112 111 Z';
const RAISED_ARM = 'M 105 95 C 111 87 118 73 124 64 C 129 55 139 57 140 65 C 142 75 129 97 115 111 Z';
const SMILE = 'M 58 112 C 63 117 70 117 76 112';

/** Yel waving (welcome) or attentive (empty states). Decorative. */
export function Yel({ pose = 'attentive', size = 96, className }: { pose?: YelPose; size?: number; className?: string }) {
  const wave = pose === 'wave';
  const viewWidth = wave ? 164.6 : 128.1;
  return (
    <svg
      viewBox={`2.95 17.95 ${viewWidth} 135.1`}
      height={size}
      width={(size * viewWidth) / 135.1}
      aria-hidden="true"
      className={cx('shrink-0', className)}
    >
      <path d={LEFT_ARM} fill={BODY_FILL} />
      <path d={wave ? RAISED_ARM : RIGHT_ARM} fill={BODY_FILL} />
      <path d={BODY} fill={BODY_FILL} />
      <rect x="39" y="138" width="19" height="15" rx="8" fill={BODY_FILL} />
      <rect x="80" y="138" width="19" height="15" rx="8" fill={BODY_FILL} />
      <rect x={wave ? 46 : 48} y="81" width="10" height="21" rx="5" fill={FACE} />
      <rect x={wave ? 77 : 79} y="81" width="10" height="21" rx="5" fill={FACE} />
      <path d={SMILE} fill="none" stroke={FACE} strokeWidth="3" strokeLinecap="round" />
      {wave ? (
        <>
          <path d="M 139 43 L 135 33" stroke={SPARK} strokeWidth="5" strokeLinecap="round" />
          <path d="M 149 47 L 154 38" stroke={SPARK} strokeWidth="5" strokeLinecap="round" />
          <path d="M 155 57 L 165 54" stroke={SPARK} strokeWidth="5" strokeLinecap="round" />
        </>
      ) : null}
    </svg>
  );
}
