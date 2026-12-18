/**
 * Selection / marquee overlay renderers and group-selection geometry helpers.
 */

export { createSelectionOverlayRenderer } from "./selectionOverlay";
export { createMarqueeOverlayRenderer } from "./marqueeOverlay";
export {
  groupResizeHandlePositions,
  groupRotationHandlePosition,
  groupRotationHandleTopAnchor,
  hitGroupResizeHandle,
  hitGroupRotationHandle,
} from "./groupSelectionGeometry";
export {
  drawRotationHandleCanvas,
  drawRotationHandleSvg,
  ROTATION_HANDLE_VISUAL_RADIUS,
} from "./rotationHandleVisual";
