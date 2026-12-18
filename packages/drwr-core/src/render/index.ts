/**
 * Render_Backend module.
 *
 * The `RenderBackend` abstraction, `NodeShapeGroup`, the SVG / Canvas 2D
 * surfaces, and the built-in `platform.testRect` node type for render checkpoints.
 */

export { NodeShapeGroup } from "./NodeShapeGroup";
export type { NodeTransform } from "./NodeShapeGroup";
export { SvgSurface } from "./SvgSurface";
export { Canvas2dSurface } from "./Canvas2dSurface";
export type { Canvas2dSurfaceOptions } from "./Canvas2dSurface";
export { PLATFORM_TEST_RECT_TYPE_ID, createTestRectNodeType } from "./testRect";
export {
  buildRoutingContext,
  compareSceneDrawItems,
  resolveEndpointWorld,
  resolvePortAttachmentLocal,
  resolvePortAttachmentWorld,
  sortedNodesForRender,
  sortedSceneItemsForRender,
} from "./scene";
export type { SceneDrawItem } from "./scene";
export { prepareConnectorCrossingStrokes } from "./prepareConnectorCrossings";
export type { PrepareConnectorCrossingStrokesInput } from "./prepareConnectorCrossings";
export { createRenderBackend } from "./factory";
export { enumerateGridSegments, gridLineStyle, gridLineStrokeAttr, MINOR_GRID_STYLE, MAJOR_GRID_STYLE } from "./gridDraw";
export type { GridLineSegment, GridLineStyle } from "./gridDraw";
export {
  OVERLAY_HANDLE_FILL_VAR,
  OVERLAY_HANDLE_STROKE_VAR,
  OVERLAY_SELECTION_STROKE_VAR,
  OVERLAY_PORT_STROKE_VAR,
  OVERLAY_PORT_FILL_VAR,
  OVERLAY_PORT_HIGHLIGHT_VAR,
  overlayColorAttr,
  readOverlayColor,
} from "./overlayColors";
export type {
  RenderBackend,
  SceneRenderContext,
  GridRenderContext,
  SnapGuidesRenderContext,
  TransformOverlayRenderContext,
} from "./types";
export { resolvePortRevealNodeId, shouldShowConnectOverlay } from "./portReveal";
export {
  computeTransformOverlayRect,
  PERIMETER_GUIDE_STYLE,
  SNAP_GUIDE_STYLE,
  TRANSFORM_OVERLAY_STYLE,
} from "./transformOverlay";
export {
  PALETTE_SHAPE_FILL_VAR,
  PALETTE_SHAPE_STROKE_VAR,
  renderNodePreviewSvg,
} from "./NodePreview";
export type { NodePreviewOptions } from "./NodePreview";
export { renderTemplatePreviewSvg } from "./TemplatePreview";
export type { TemplatePreviewOptions } from "./TemplatePreview";
export {
  LABEL_COLOR,
  LABEL_FONT_FAMILY,
  LABEL_FONT_SIZE,
  LABEL_FONT_WEIGHT,
  LABEL_INSET_PX,
  LABEL_OUTSIDE_GAP_PX,
  LABEL_TOP_BEARING_RATIO,
  canvasTextAlign,
  canvasTextBaseline,
  clampDiagramDefaults,
  effectiveHorizontalAlign,
  effectiveLabelColor,
  effectiveLabelFontFamily,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelOpacity,
  effectiveLabelVerticalAdjust,
  effectiveVerticalAlign,
  isEditingConnectorLabel,
  isEditingNodeLabel,
  labelDomAnchorTransform,
  labelCounterScale,
  labelInsetLocal,
  labelOutsideGapLocal,
  labelTopBearingPx,
  localLabelFontSize,
  localStrokeWidth,
  nodeLabelClientAnchor,
  nodeLabelLocalAnchor,
  svgDominantBaseline,
  svgTextAnchor,
  worldPointToClient,
} from "./labelPlacement";
export {
  LABEL_LINE_HEIGHT_RATIO,
  createCanvasLabelMetrics,
  createCanvasTextMeasurer,
  labelBlockInkHeight,
  labelCanvasFont,
  labelContentHeight,
  labelEdgePads,
  labelLineHeight,
  layoutNodeLabelBlock,
  nodeLabelEditorClientBox,
  nodeLabelWorldPoints,
  wrapLabelText,
} from "./labelLayout";
export type {
  LabelLayoutMetrics,
  NodeLabelBlockLayout,
  NodeLabelEditorClientBox,
} from "./labelLayout";
export {
  localStrokeDashPattern,
  strokeDashPattern,
  strokeDashSvgAttr,
} from "./strokeDash";
