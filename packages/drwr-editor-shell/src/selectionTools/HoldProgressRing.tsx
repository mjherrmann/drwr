/**
 * Circular ring progress overlaid on Lock/Unlock icon buttons.
 */

import type { CSSProperties } from "react";

const SIZE = 28;
const STROKE = 2.5;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export type HoldProgressRingProps = {
  readonly progress: number;
  readonly visible: boolean;
};

/** SVG stroke-dashoffset ring; does not capture pointer events. */
export function HoldProgressRing({
  progress,
  visible,
}: HoldProgressRingProps): React.ReactElement | null {
  if (!visible || progress <= 0) return null;

  const clamped = Math.min(1, Math.max(0, progress));
  const offset = CIRCUMFERENCE * (1 - clamped);
  const style: CSSProperties = {
    position: "absolute",
    inset: 0,
    margin: "auto",
    pointerEvents: "none",
    width: SIZE,
    height: SIZE,
  };

  return (
    <svg
      className="selection-panel__hold-ring"
      width={SIZE}
      height={SIZE}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      aria-hidden="true"
      style={style}
    >
      <circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeOpacity={0.2}
        strokeWidth={STROKE}
      />
      <circle
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth={STROKE}
        strokeLinecap="round"
        strokeDasharray={CIRCUMFERENCE}
        strokeDashoffset={offset}
        transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
      />
    </svg>
  );
}
