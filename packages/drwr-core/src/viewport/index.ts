/**
 * Viewport and interaction module.
 */

export { GestureSession } from "./gesture";
export type { GestureKind, IGestureSession } from "./gesture";
export { ViewportController } from "./ViewportController";
export type { FitWorldRectOptions, ViewportControllerOptions } from "./ViewportController";
export {
  normalizeWheelDelta,
  resetWheelEventClassifier,
  wheelEventPrefersZoom,
  WHEEL_LINE_HEIGHT_PX,
  WHEEL_PAGE_HEIGHT_FALLBACK_PX,
  WHEEL_PIXEL_NOTCH_MIN_PX,
  WHEEL_TRACKPAD_MAX_ABS_DELTA_Y,
  WHEEL_AXIS_EPS_PX,
  WHEEL_EMPTY_EPS_PX,
  WHEEL_ZERO_DY_MOUSE_LOCK_COUNT,
  WHEEL_CHANNEL_IDLE_MS,
  WHEEL_TRACKPAD_STICKY_MS,
} from "./wheelDelta";
export type { NormalizeWheelDeltaOptions, WheelInputChannel } from "./wheelDelta";
export {
  multiTouchPanDelta,
  multiTouchPinchFactor,
  touchDistance,
  touchMidpoint,
  MULTI_TOUCH_PINCH_MIN_RATIO,
} from "./multiTouchViewport";
export { GridRenderer } from "./GridRenderer";
export { InteractionController, resolveHoveredNodeId } from "./InteractionController";
export { DiagramSurfaceController } from "./DiagramSurfaceController";
export { computeVisibleWorldBounds } from "./visibleBounds";
export {
  nodeHitTest,
  defaultRectOutlineRing,
  nodePerimeterDistanceWorld,
  nodeHoverBandHitTest,
  findTopmostNodeInHoverBand,
} from "./hitTest/nodeHitTest";
export {
  normalizeSelectionRect,
  rectsIntersect,
  segmentIntersectsRect,
  type RectHitResult,
} from "./hitTest/rectHitTest";
export { DefaultHitTester } from "./hitTest/HitTester";
export type { HitTester, DefaultHitTesterOptions } from "./hitTest/HitTester";
export {
  samplePolyline,
  pointNearPolyline,
  pointToSegmentDistance,
  minDistanceToClosedPolygon,
  distance,
} from "./hitTest/pathSampling";
export {
  findNearestPort,
  findNearestPortOnNode,
  findNearestPortForConnect,
  findNearestPortOnNodeForConnect,
  findShapeBodyPortFallback,
  findTopmostNodeAt,
  isPortInLineOfSight,
  nodePaintsAbove,
  portMagnetRadiusWorld,
  portStartArrowOutwardWorld,
  portConnectSearchRadiusWorld,
  portClaimRadiusWorld,
  portInwardClaimWorld,
  portHitWithinClaim,
  isCardinalStartArrowPortId,
  resolveDragConnectTarget,
  resolveDragConnectPreviewTarget,
  type PortHit,
} from "./portHitTest";
