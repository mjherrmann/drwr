/**
 * Plugin_Host module.
 *
 * Plugin interfaces, the node/connector/tool registries with the renderer-triad
 * registration gate, the `PluginHost`, and the built-in platform tools.
 */

export { PluginHost } from "./PluginHost";
export type { PluginHostOptions } from "./PluginHost";
export { DefaultNodeRegistry } from "./NodeRegistry";
export { DefaultConnectorRegistry } from "./ConnectorRegistry";
export { DefaultToolRegistry } from "./ToolRegistry";
export { PAN_TOOL_ID, SELECT_TOOL_ID, panTool, selectTool, isAdditiveModifier } from "./builtinTools";
export {
  MARQUEE_SELECT_TOOL_ID,
  createMarqueeSelectTool,
} from "../tools/MarqueeSelectTool";
export { MOVE_NODE_TOOL_ID, createMoveNodeTool } from "../tools/MoveNodeTool";
export {
  RESIZE_HANDLE_TOOL_ID,
  createResizeHandleTool,
} from "../tools/ResizeHandleTool";
export {
  ROTATION_HANDLE_TOOL_ID,
  createRotationHandleTool,
} from "../tools/RotationHandleTool";
export {
  ROTATION_HANDLE_OFFSET,
  ROTATION_HANDLE_RADIUS,
  hitRotationHandle,
  pointerAngleDeg,
  rotationHandlePosition,
  rotationHandleTopAnchor,
} from "../tools/rotationHandleGeometry";
export {
  RESIZE_HANDLE_SIZE,
  hitResizeHandle,
  resizeHandlePositions,
  cornerResizeHandlePositions,
  isCardinalResizeHandleId,
} from "../tools/resizeHandleGeometry";
export { getSelectionCorners } from "../tools/selectionGeometry";
export {
  getViewportZoom,
  getSingleSelectedNode,
  getSelectedNodes,
  isGroupSelectionDrag,
} from "../tools/toolUtils";
export {
  armSelectionBoundsGesture,
  beginEmptyClick,
  isSelectionBoundsGestureArmed,
  markMarqueeConsumed,
  resetEmptyClickState,
  shouldClearSelectionOnEmptyClickUp,
} from "../tools/emptyClickState";
export { assertConnectorTriad, assertNodeTriad } from "./validation";

export {
  DefaultUiContributionRegistry,
  createUiContributionRegistry,
} from "./UiContributionRegistry";
export type {
  UiComponent,
  UiContribution,
  UiContributionRegistry,
  UiSlotId,
} from "./UiContributionRegistry";
export {
  DefaultSelectionToolUiRegistry,
  createSelectionToolUiRegistry,
} from "./SelectionToolUiRegistry";
export type {
  SelectionToolUiBinding,
  SelectionToolUiRegistry,
} from "./SelectionToolUiRegistry";
export {
  DefaultContextMenuContributionRegistry,
  createContextMenuContributionRegistry,
} from "./ContextMenuContributionRegistry";
export type {
  ContextMenuContribution,
  ContextMenuContributionRegistry,
  ContextMenuHostContext,
  ContextMenuId,
  ContextMenuIdList,
  ResolvedContextMenuItem,
} from "./ContextMenuContributionRegistry";
export {
  DefaultFileMenuContributionRegistry,
  createFileMenuContributionRegistry,
} from "./FileMenuContributionRegistry";
export type {
  FileMenuContribution,
  FileMenuContributionRegistry,
  FileMenuHostContext,
  FileMenuSectionGroup,
  FileMenuSectionId,
  ResolvedFileMenuActionItem,
  ResolvedFileMenuFileImportItem,
  ResolvedFileMenuItem,
} from "./FileMenuContributionRegistry";

export { TOOL_CATEGORIES } from "./types";
export type {
  CanvasTool,
  ConnectOverlayContext,
  ConnectOverlayRenderer,
  ConnectorCanvas2dRenderer,
  ConnectorCrossingPathInput,
  ConnectorJsonAdapter,
  ConnectorRegistry,
  ConnectorRendererTriad,
  ConnectorStrokeOpcode,
  ConnectorSvgRenderer,
  ConnectorTypeDefinition,
  DecoratedConnectorStroke,
  DiagramPlugin,
  HitTarget,
  LocalRenderContext,
  NodeCanvas2dRenderer,
  NodeJsonAdapter,
  NodeRegistry,
  NodeRendererTriad,
  NodeSvgRenderer,
  NodeTypeDefinition,
  PaletteItem,
  PalettePreviewOverrides,
  PathGeometry,
  PluginContext,
  PortDefinition,
  GetPortsContext,
  PrepareConnectorCrossingsFn,
  RoutingContext,
  SelectionApplicability,
  SelectionApplyMode,
  SelectionOverlayContext,
  SelectionOverlayRenderer,
  SelectionTargetKind,
  SelectionToolDefinition,
  ToolCategoryId,
  ToolContext,
  ToolRegistry,
  ToolSurface,
} from "./types";
