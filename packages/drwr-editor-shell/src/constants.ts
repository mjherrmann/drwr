import type {
  ArrowHeadKind,
  ConnectorCrossingMode,
  ConnectorRouting,
} from "@drwr/core";

/** Shared arrow-head options for connector defaults and properties panel. */
export const ARROW_HEAD_KINDS: readonly ArrowHeadKind[] = [
  "none",
  "triangle",
  "diamond",
  "circle",
];

/** Shared connector routing modes for defaults and properties panel. */
export const ROUTING_MODES: readonly ConnectorRouting[] = [
  "straight",
  "bezier",
  "orthogonal",
];

/** Document-wide connector crossing modes for defaults and properties panel. */
export const CROSSING_MODES: readonly ConnectorCrossingMode[] = [
  "none",
  "jump",
  "gap",
];

/** Stroke dash tokens used by node/connector style controls. */
export type StrokeDashKind = "solid" | "dashed" | "dotted";

export const STROKE_DASH_KINDS: readonly StrokeDashKind[] = [
  "solid",
  "dashed",
  "dotted",
];
