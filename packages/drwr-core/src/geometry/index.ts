/**
 * Shared geometry module.
 *
 * Rotation/angle math, node local↔world transform helpers, affine matrix
 * utilities, viewport coordinate conversion, grid snapping, and rect helpers.
 * Consumed by the render backends, Hit_Tester, commands, and diagram plugins.
 */

export {
  getRotatedCorners,
  normalizeAngle,
  rectCenter,
  rotatePoint,
  unrotatePoint,
} from "./rotation";

export {
  buildNodeTransformMatrix,
  getTransformedCorners,
  mapLocalToWorld,
  mapWorldToLocal,
  pointInTransformedRect,
  scalePoint,
  unscalePoint,
} from "./transform";

export {
  applyMatrix,
  composeMatrices,
  identityMatrix,
  multiplyMatrix,
  rotationMatrix,
  scaleMatrix,
  translationMatrix,
} from "./matrix";
export type { AffineMatrix } from "./matrix";

export { computeCullingRect, screenSizeToWorld, screenToWorld, worldToScreen } from "./viewport";
export type { ViewportTransform } from "./viewport";

export {
  computeEffectiveGridUnit,
  gridLineRange,
  isRectCornerSnappedToGrid,
  snapAngleToStep,
  snapNodeAabbTranslationDelta,
  snapPoint,
  snapRectDimensions,
  snapRectOrigin,
  snapScalar,
} from "./grid";

export {
  computeAlignmentSnap,
  computeNodeAlignmentSnap,
  peerOnlyGuides,
  resizeFreeEdgesFromHandleAnchor,
  unionTransformOverlayAabb,
} from "./alignmentSnap";
export type {
  AlignmentSnapInput,
  AlignmentSnapResult,
  ResizeFreeEdge,
  ResizeFreeEdges,
  SnapGuide,
  SnapGuideAxis,
  SnapGuideKind,
} from "./alignmentSnap";

export { pointsEqual, rectCorners, rectsEqual, pointInRect, boundingBoxOfPoints } from "./rect";

export {
  endpointAttachesToNode,
  endpointNodeId,
  endpointRefsEqual,
  freeEndpoint,
  isFreeEndpoint,
  isPortEndpoint,
  lineEndpointsEquivalent,
  portEndpoint,
} from "./endpoints";

export {
  resolvePointerLineEndpoint,
  type ResolvePointerLineEndpointArgs,
  type ResolvedLineEndpoint,
} from "./lineEndpoint";

export {
  connectorHasTranslateableGeometry,
  frameVisualAabb,
  nodeAabbCenter,
  pointInRectInclusive,
  resolveFrameContentConnectors,
  resolveFrameContents,
  translateConnectorGeometry,
} from "./frameContainment";

export {
  computeAlignDistributeMoves,
  selectionUnionAabb,
  visualAabb,
} from "./alignDistribute";
export type { AlignDistributeMove, AlignDistributeOp } from "./alignDistribute";

export {
  buildConnectorSideGroups,
  clampSideDistributeLevel,
  clampSideInset,
  computeConnectorSideDistributePatches,
  DEFAULT_SIDE_DISTRIBUTE_LEVEL,
  DEFAULT_SIDE_INSET,
  evenSideParameters,
  hasConnectorSideGroup,
  MAX_SIDE_INSET,
  SIDE_DISTRIBUTE_EVEN_LEVEL,
  SIDE_DISTRIBUTE_HALF_STEPS,
  SIDE_DISTRIBUTE_MAX_LEVEL,
  SIDE_DISTRIBUTE_MIN_LEVEL,
  SIDE_DISTRIBUTE_STEP,
  SIDE_INSET_STEP,
  sideAndTFromPortId,
  sideDistributeParameters,
  sidesAndTFromPortId,
} from "./connectorSideDistribute";
export type {
  ConnectorEndpointPatchEntry,
  ConnectorEndpointRole,
  ConnectorSideDistributeContext,
  ConnectorSideDistributeSelection,
  ConnectorSideGroup,
  ConnectorSideGroupMember,
  SideAndT,
} from "./connectorSideDistribute";

export {
  closestOutlineEdgeLocation,
  projectMarkerToOutline,
} from "./outlineEdgeLocate";
export type { OutlineEdgeLocation } from "./outlineEdgeLocate";

export {
  buildResizeStartSnapshot,
  computeResizePreview,
  mapLocalToWorldWithPose,
} from "./resize";
export type {
  ResizeHandleId,
  ResizePreviewOptions,
  ResizePreviewPose,
  ResizeStartSnapshot,
} from "./resize";

export {
  buildGroupResizeStartSnapshot,
  buildGroupRotateStartSnapshot,
  captureNodePoseSnapshots,
  computeGroupMovePreview,
  computeGroupResizePreview,
  computeGroupRotatePreview,
  computeGroupRotatePreviewWithDelta,
  groupResizeAnchorWorld,
} from "./groupTransform";
export type {
  GroupMovePreview,
  GroupResizeStartSnapshot,
  GroupRotateStartSnapshot,
  NodePoseSnapshot,
} from "./groupTransform";

export {
  arrowHeadShape,
  arrowHeadStrokeOverhang,
  arrowHeadSvgPath,
  drawArrowHeadCanvas,
  insetArrowTip,
} from "./arrowHead";
export type { ArrowHeadParams, ArrowHeadShape } from "./arrowHead";

export { labelAtPathMidpoint } from "./pathMidpoint";

export { segmentIntersection, segmentsIntersect } from "./segmentIntersection";
export type { SegmentIntersection } from "./segmentIntersection";

export { computeFlipMoves, mirrorPortId } from "./flip";
export type { FlipAxis, FlipNodeEntry } from "./flip";
