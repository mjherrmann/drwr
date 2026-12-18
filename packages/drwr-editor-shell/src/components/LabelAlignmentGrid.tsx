import { useEffect, useRef, useState } from "react";

import {
  effectiveHorizontalAlign,
  effectiveVerticalAlign,
  type DiagramLabel,
  type LabelHorizontalAlign,
  type LabelVerticalAlign,
} from "@drwr/core";
import "./LabelAlignmentGrid.css";

export const HORIZONTAL_ALIGNS = ["left", "center", "right"] as const satisfies readonly LabelHorizontalAlign[];
/** Inside rows only — outside-top is a separate row above the pad face. */
export const INSIDE_VERTICAL_ALIGNS = ["top", "middle", "bottom"] as const satisfies readonly LabelVerticalAlign[];
export const VERTICAL_ALIGNS = ["above", "top", "middle", "bottom"] as const satisfies readonly LabelVerticalAlign[];

export type AlignZone = {
  readonly horizontalAlign: LabelHorizontalAlign;
  readonly verticalAlign: LabelVerticalAlign;
};

/** Row-major 4×3 order: outside-top first, then inside top→bottom. */
export const ALIGNMENT_GRID: readonly AlignZone[] = VERTICAL_ALIGNS.flatMap((verticalAlign) =>
  HORIZONTAL_ALIGNS.map((horizontalAlign) => ({ horizontalAlign, verticalAlign })),
);

/** Wheel cycle uses the same left-to-right, top-to-bottom grid order. */
export const WHEEL_ALIGN_ORDER: readonly AlignZone[] = ALIGNMENT_GRID;

type LabelAlignmentGridProps = {
  readonly label: DiagramLabel | undefined;
  readonly className?: string;
  /** Accessible + visible caption (defaults to "Align"). */
  readonly "aria-label"?: string;
  readonly onSelect: (align: LabelHorizontalAlign, verticalAlign: LabelVerticalAlign) => void;
};

/**
 * Map a point in the combined hit area (0–1): top quarter = outside-top,
 * lower three quarters = inside 3×3.
 */
export function zoneFromPadPoint(x: number, y: number): AlignZone {
  const nx = Math.min(1, Math.max(0, x));
  const ny = Math.min(1, Math.max(0, y));
  const horizontalAlign: LabelHorizontalAlign =
    nx < 1 / 3 ? "left" : nx < 2 / 3 ? "center" : "right";
  const verticalAlign: LabelVerticalAlign =
    ny < 1 / 4 ? "above" : ny < 2 / 4 ? "top" : ny < 3 / 4 ? "middle" : "bottom";
  return { horizontalAlign, verticalAlign };
}

export function indexOfAlignZone(
  order: readonly AlignZone[],
  horizontalAlign: LabelHorizontalAlign,
  verticalAlign: LabelVerticalAlign,
): number {
  return order.findIndex(
    (zone) =>
      zone.horizontalAlign === horizontalAlign && zone.verticalAlign === verticalAlign,
  );
}

/** Next wheel index with wrap (scroll up advances through the grid). */
export function nextWheelAlignIndex(
  currentIndex: number,
  deltaY: number,
  length: number,
): number {
  if (deltaY === 0 || length <= 0) return currentIndex;
  const from = currentIndex >= 0 ? currentIndex : 0;
  const step = deltaY < 0 ? 1 : -1;
  return (from + step + length) % length;
}

/**
 * Align control: outside-top row sits above a bordered 3×3 face (the shape),
 * matching outside vs inside placement.
 */
export function LabelAlignmentGrid({
  label,
  className,
  "aria-label": ariaLabel = "Align",
  onSelect,
}: LabelAlignmentGridProps): React.ReactElement {
  const surfaceRef = useRef<HTMLButtonElement>(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const activeHRef = useRef<LabelHorizontalAlign>("center");
  const activeVRef = useRef<LabelVerticalAlign>("middle");
  const [hover, setHover] = useState<AlignZone | null>(null);
  const activeH = effectiveHorizontalAlign(label);
  const activeV = effectiveVerticalAlign(label);
  activeHRef.current = activeH;
  activeVRef.current = activeV;
  const rootClass = className
    ? `label-align-pad ${className}`
    : "label-align-pad";

  const zoneFromEvent = (clientX: number, clientY: number): AlignZone | null => {
    const surface = surfaceRef.current;
    if (surface === null) return null;
    const rect = surface.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return zoneFromPadPoint(
      (clientX - rect.left) / rect.width,
      (clientY - rect.top) / rect.height,
    );
  };

  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const current = indexOfAlignZone(
        WHEEL_ALIGN_ORDER,
        activeHRef.current,
        activeVRef.current,
      );
      const next = nextWheelAlignIndex(current, event.deltaY, WHEEL_ALIGN_ORDER.length);
      const zone = WHEEL_ALIGN_ORDER[next];
      if (zone === undefined) return;
      onSelectRef.current(zone.horizontalAlign, zone.verticalAlign);
    };

    surface.addEventListener("wheel", handleWheel, { passive: false });
    return () => surface.removeEventListener("wheel", handleWheel);
  }, []);

  return (
    <div className={rootClass}>
      <span className="label-align-pad__caption">{ariaLabel}</span>
      <button
        ref={surfaceRef}
        type="button"
        className="label-align-pad__surface"
        aria-label={`${ariaLabel}: ${activeH} ${activeV}`}
        data-align={activeH}
        data-vertical={activeV}
        onClick={(event) => {
          const zone = zoneFromEvent(event.clientX, event.clientY);
          if (zone !== null) onSelect(zone.horizontalAlign, zone.verticalAlign);
        }}
        onPointerMove={(event) => {
          const zone = zoneFromEvent(event.clientX, event.clientY);
          setHover(zone);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {/* Shape face + upward outside extension (dotted top = outside-top). */}
        <span className="label-align-pad__outside" aria-hidden="true" />
        <span className="label-align-pad__face" aria-hidden="true" />
        {hover !== null &&
        (hover.horizontalAlign !== activeH || hover.verticalAlign !== activeV) ? (
          <span
            className="label-align-pad__cell label-align-pad__cell--ghost"
            data-align={hover.horizontalAlign}
            data-vertical={hover.verticalAlign}
            aria-hidden="true"
          />
        ) : null}
        <span
          className="label-align-pad__cell label-align-pad__cell--active"
          data-align={activeH}
          data-vertical={activeV}
          aria-hidden="true"
        />
      </button>
    </div>
  );
}
