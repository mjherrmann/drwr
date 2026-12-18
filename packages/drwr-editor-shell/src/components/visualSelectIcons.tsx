import {
  arrowHeadShape,
  arrowHeadSvgPath,
  strokeDashSvgAttr,
  type ArrowHeadKind,
  type ConnectorCrossingMode,
  type ConnectorRouting,
} from "@drwr/core";

import type { StrokeDashKind } from "../constants";
import type { VisualSelectOption } from "./VisualSelect";

const ICON_STROKE = "currentColor";
const ICON_FILL = "currentColor";

export type { StrokeDashKind };

/** Short shaft + arrow head preview for start (left) or end (right). */
export function ArrowHeadIcon({
  kind,
  end,
}: {
  readonly kind: ArrowHeadKind;
  readonly end: "start" | "end";
}): React.ReactElement {
  const tip = end === "end" ? { x: 34, y: 10 } : { x: 6, y: 10 };
  const direction = end === "end" ? { x: 1, y: 0 } : { x: -1, y: 0 };
  const shaftFrom = end === "end" ? { x: 4, y: 10 } : { x: 36, y: 10 };
  const shape = arrowHeadShape({ kind, tip, direction, size: 10 });
  const pathD = arrowHeadSvgPath(shape);
  const shaftTo =
    kind === "none"
      ? tip
      : shape.circle !== undefined
        ? {
            x: shape.circle.center.x - direction.x * shape.circle.radius,
            y: shape.circle.center.y - direction.y * shape.circle.radius,
          }
        : {
            x: tip.x - direction.x * 10,
            y: tip.y - direction.y * 10,
          };

  return (
    <svg
      className="visual-select-icon"
      viewBox="0 0 40 20"
      width="40"
      height="20"
      aria-hidden="true"
    >
      <line
        x1={shaftFrom.x}
        y1={shaftFrom.y}
        x2={shaftTo.x}
        y2={shaftTo.y}
        stroke={ICON_STROKE}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      {pathD !== "" ? <path d={pathD} fill={ICON_FILL} /> : null}
      {shape.circle !== undefined ? (
        <circle
          cx={shape.circle.center.x}
          cy={shape.circle.center.y}
          r={shape.circle.radius}
          fill={ICON_FILL}
        />
      ) : null}
    </svg>
  );
}

/** Mini path preview for connector routing modes. */
export function RoutingIcon({
  routing,
}: {
  readonly routing: ConnectorRouting;
}): React.ReactElement {
  let d: string;
  if (routing === "straight") {
    d = "M 4 16 L 36 4";
  } else if (routing === "bezier") {
    d = "M 4 16 C 10 6, 30 14, 36 4";
  } else {
    d = "M 4 16 L 4 10 L 36 10 L 36 4";
  }

  return (
    <svg
      className="visual-select-icon"
      viewBox="0 0 40 20"
      width="40"
      height="20"
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke={ICON_STROKE}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Horizontal stroke preview for solid / dashed / dotted. */
export function DashIcon({
  dash,
}: {
  readonly dash: StrokeDashKind;
}): React.ReactElement {
  const dasharray = strokeDashSvgAttr(dash) ?? undefined;

  return (
    <svg
      className="visual-select-icon"
      viewBox="0 0 40 20"
      width="40"
      height="20"
      aria-hidden="true"
    >
      <line
        x1="4"
        y1="10"
        x2="36"
        y2="10"
        stroke={ICON_STROKE}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeDasharray={dasharray}
      />
    </svg>
  );
}

/** Mini preview of document-wide connector crossing treatment. */
export function CrossingIcon({
  mode,
}: {
  readonly mode: ConnectorCrossingMode;
}): React.ReactElement {
  // Vertical stroke is the lower (underpass) connector; horizontal is upper (on top).
  const lower =
    mode === "gap" ? (
      <>
        <line x1="20" y1="2" x2="20" y2="7" />
        <line x1="20" y1="13" x2="20" y2="18" />
      </>
    ) : (
      <line x1="20" y1="2" x2="20" y2="18" />
    );

  const upper =
    mode === "jump" ? (
      <path d="M 4 10 L 14 10 A 6 6 0 0 1 26 10 L 36 10" />
    ) : (
      <line x1="4" y1="10" x2="36" y2="10" />
    );

  return (
    <svg
      className="visual-select-icon"
      viewBox="0 0 40 20"
      width="40"
      height="20"
      aria-hidden="true"
      fill="none"
      stroke={ICON_STROKE}
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {lower}
      {upper}
    </svg>
  );
}

const ARROW_LABELS: Record<ArrowHeadKind, string> = {
  none: "None",
  triangle: "Triangle",
  diamond: "Diamond",
  circle: "Circle",
};

const ROUTING_LABELS: Record<ConnectorRouting, string> = {
  straight: "Straight",
  bezier: "Bezier",
  orthogonal: "Orthogonal",
};

const DASH_LABELS: Record<StrokeDashKind, string> = {
  solid: "Solid",
  dashed: "Dashed",
  dotted: "Dotted",
};

const CROSSING_LABELS: Record<ConnectorCrossingMode, string> = {
  none: "None",
  jump: "Jump",
  gap: "Gap",
};

export function arrowHeadOptions(
  end: "start" | "end",
  kinds: readonly ArrowHeadKind[],
): readonly VisualSelectOption<ArrowHeadKind>[] {
  return kinds.map((kind) => ({
    value: kind,
    label: ARROW_LABELS[kind],
    icon: <ArrowHeadIcon kind={kind} end={end} />,
  }));
}

export function routingOptions(
  modes: readonly ConnectorRouting[],
): readonly VisualSelectOption<ConnectorRouting>[] {
  return modes.map((routing) => ({
    value: routing,
    label: ROUTING_LABELS[routing],
    icon: <RoutingIcon routing={routing} />,
  }));
}

export function dashOptions(
  kinds: readonly StrokeDashKind[],
): readonly VisualSelectOption<StrokeDashKind>[] {
  return kinds.map((dash) => ({
    value: dash,
    label: DASH_LABELS[dash],
    icon: <DashIcon dash={dash} />,
  }));
}

export function crossingOptions(
  modes: readonly ConnectorCrossingMode[],
): readonly VisualSelectOption<ConnectorCrossingMode>[] {
  return modes.map((mode) => ({
    value: mode,
    label: CROSSING_LABELS[mode],
    icon: <CrossingIcon mode={mode} />,
  }));
}
