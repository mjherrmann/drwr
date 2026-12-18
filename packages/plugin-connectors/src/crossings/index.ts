/**
 * Connector crossing detection and decoration (draw-only).
 *
 * v1 non-goals: no per-connector override, no auto-reroute, no connector–node
 * crossings, and no new z-order UI. Upper/lower follows paint order (`zIndex`,
 * then document insertion index). Decorations are never written into
 * Connector_Record or JSON.
 */

export {
  CROSSING_RADIUS_MIN,
  CROSSING_RADIUS_STROKE_FACTOR,
  jumpRadius,
} from "./config";
export { detectProperCrossings } from "./detect";
export type { CrossingEvent, DetectProperCrossingsOptions } from "./detect";
export { decorateConnectorStroke } from "./decorate";
export type { CrossingOnPath, DecoratedStroke, StrokeOpcode } from "./decorate";
export {
  applyDecoratedStrokeCanvas,
  decoratedStrokeToSvgPath,
  prepareConnectorCrossings,
  prepareConnectorDrawPass,
} from "./batchDraw";
export type { PreparedConnectorDraw } from "./batchDraw";
