/**
 * Plugin_Host type contracts.
 *
 * Node and connector types register a complete renderer triad (svg / canvas2d /
 * json). The registries expose lookup plus bounds/ports/hit-test delegation used
 * by the render surfaces and Hit_Tester. Tools receive a ToolContext with
 * coordinate conversion, hit testing, and the engine.
 */

import type { ConnectPreviewState, LabelEditTarget } from "../events/eventMap";
import type { IDiagramEngine, SelectionState } from "../engine/types";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  DiagramLabel,
  LabelHorizontalAlign,
  LabelVerticalAlign,
  NodeId,
  NodeRecord,
  Point,
  Rect,
  ShapeStyle,
} from "../types";
import type { ContextMenuContributionRegistry } from "./ContextMenuContributionRegistry";
import type { FileMenuContributionRegistry } from "./FileMenuContributionRegistry";
import type { SelectionToolUiRegistry } from "./SelectionToolUiRegistry";
import type { UiContributionRegistry } from "./UiContributionRegistry";

/** Optional overrides applied only when building a palette preview thumbnail. */
export interface PalettePreviewOverrides {
  readonly bounds?: Pick<Rect, "width" | "height">;
  readonly style?: Partial<ShapeStyle>;
  readonly label?: Partial<DiagramLabel>;
  /**
   * When set, draws the palette tile instead of `renderers.svg.drawLocal`.
   * Canvas placement still uses the normal renderer triad.
   */
  readonly drawSvg?: (group: SVGGElement, node: NodeRecord) => void;
}

/**
 * Draw-only stroke opcodes for connector crossing decorations (jump arcs, gap
 * subpaths). Shared by core surfaces and plugin renderers; never persisted.
 */
export type ConnectorStrokeOpcode =
  | { readonly op: "move"; readonly p: Point }
  | { readonly op: "line"; readonly p: Point }
  | {
      readonly op: "arc";
      readonly center: Point;
      readonly radius: number;
      readonly startAngle: number;
      readonly endAngle: number;
      readonly anticlockwise: boolean;
    };

/** Prepared crossing decoration for one connector stroke. */
export interface DecoratedConnectorStroke {
  readonly opcodes: readonly ConnectorStrokeOpcode[];
}

/** Path sample fed into {@link PrepareConnectorCrossingsFn}. */
export interface ConnectorCrossingPathInput {
  readonly points: readonly Point[];
  readonly strokeWidth: number;
  /** Connector paint rank — higher draws later (on top). */
  readonly zIndex: number;
  /** Document insertion index; breaks zIndex ties (matches scene draw order). */
  readonly documentIndex: number;
}

/**
 * Plugin-registered crossing prepare: detect + decorate from undecorated paths.
 * Returns only connectors that need a decorated stroke (omit undecorated).
 */
export type PrepareConnectorCrossingsFn = (
  document: Pick<DiagramDocument, "defaults">,
  paths: ReadonlyMap<ConnectorId, ConnectorCrossingPathInput>,
) => ReadonlyMap<ConnectorId, DecoratedConnectorStroke>;

/** Context passed to plugin renderers during a scene draw pass. */
export interface LocalRenderContext {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  /** When set, the matching canvas label is omitted so the DOM editor is sole text. */
  readonly labelEditTarget?: LabelEditTarget | null;
  /** When set, the matching code-block canvas text is omitted for the DOM editor. */
  readonly codeBlockEditTarget?: NodeId | null;
  /**
   * When true, omit code-block text/placeholder for every code-block node so
   * DOM CodeMirror overlays are the sole content (interactive app). Export leaves this unset.
   */
  readonly hideCodeBlockContent?: boolean;
  /**
   * When set, draw this stroke instead of the undecorated path geometry.
   * Arrows and labels still use the undecorated path. Never persisted.
   */
  readonly connectorDecoratedStroke?: DecoratedConnectorStroke | null;
}

/** A named connection port in node-local coordinates (`0..w × 0..h`). */
export interface PortDefinition {
  readonly id: string;
  readonly local: Point;
}

/** Optional context for Port_Offer_Set generation. */
export interface GetPortsContext {
  readonly effectiveGridUnit: number;
}

/** Palette (toolbox) metadata for a node or connector type. */
export interface PaletteItem {
  readonly typeId: string;
  readonly label: string;
  /** Left-palette grouping only — unrelated to {@link ToolCategoryId}. */
  readonly category: string;
  readonly icon?: string;
  /**
   * When set, palette activation sets this CanvasTool id instead of node place/drop.
   */
  readonly canvasToolId?: string;
}

/** Host section id that types opt into (e.g. `"style"`, `"align"`). */
export type ToolCategoryId = string & { readonly __brand?: "ToolCategoryId" };

export const TOOL_CATEGORIES = {
  style: "style",
  cornerRadius: "cornerRadius",
  label: "label",
  connector: "connector",
  align: "align",
  group: "group",
  diagramDefaults: "diagramDefaults",
} as const satisfies Record<string, ToolCategoryId>;

export type ToolSurface = "propertiesPanel" | "floatingPanel" | "canvasTool";

export type SelectionApplyMode = "perTarget" | "selectionAsUnit";

export type SelectionTargetKind = "nodes" | "connectors" | "mixed";

export interface SelectionApplicability {
  /** Inclusive; omit = no lower bound. */
  readonly minSelectedCount?: number;
  /** Inclusive; omit = no upper bound. */
  readonly maxSelectedCount?: number;
  /** When set, selection must contain at least this many nodes. */
  readonly minNodeCount?: number;
  /** When set, selection must contain at least this many connectors. */
  readonly minConnectorCount?: number;
  /**
   * Allowed selection compositions.
   * - `"nodes"`: connectorIds.length === 0 and nodeIds.length > 0
   * - `"connectors"`: nodeIds.length === 0 and connectorIds.length > 0
   * - `"mixed"`: both lengths > 0
   * Empty/omit = any non-empty composition that passes count constraints.
   */
  readonly allowedTargetKinds?: readonly SelectionTargetKind[];
  /**
   * When true, the tool also matches if the live document has ≥1 connector
   * side group for the selection (OR with the count-based match of the other
   * fields). Fails closed when connectors are not provided to the matcher.
   */
  readonly orHasConnectorSideGroup?: boolean;
}

/** Metadata-only selection tool contribution (no React UI). */
export interface SelectionToolDefinition {
  readonly toolId: string;
  /** Human-readable control label shown in the section. */
  readonly label: string;
  readonly category: ToolCategoryId;
  readonly isDefaultTool: boolean;
  /** Required when `isDefaultTool` is false. */
  readonly applyMode?: SelectionApplyMode;
  readonly surfaces: readonly ToolSurface[];
  /** Required when `isDefaultTool` is false. */
  readonly applicability?: SelectionApplicability;
  /**
   * When surfaces includes `"canvasTool"`, id of an existing CanvasTool
   * (may equal toolId). Ignored otherwise.
   */
  readonly canvasToolId?: string;
  /**
   * Display order within the category Properties grid (lower first).
   * Omit → treated as 0; ties break by `toolId` localeCompare.
   */
  readonly propertiesOrder?: number;
  /**
   * Column span in the category CSS grid (1–12). Omit → full width (12).
   * Sibling tools wrap into remaining columns.
   */
  readonly propertiesColumnSpan?: number;
}

/** A resolved connector path in world space. */
export interface PathGeometry {
  readonly svgPath: string;
  readonly points: readonly Point[];
}

/** Inputs to connector path computation (endpoints resolved to world points). */
export interface RoutingContext {
  readonly connector: ConnectorRecord;
  readonly document: DiagramDocument;
  readonly sourcePoint: Point;
  readonly targetPoint: Point;
  /** Present when built via {@link buildRoutingContext}; used for port tangent resolution. */
  readonly nodeRegistry?: NodeRegistry;
}

export interface NodeSvgRenderer {
  drawLocal(group: SVGGElement, node: NodeRecord, ctx: LocalRenderContext): void;
}

export interface NodeCanvas2dRenderer {
  drawLocal(ctx: CanvasRenderingContext2D, node: NodeRecord, local: LocalRenderContext): void;
}

export interface NodeJsonAdapter {
  serialize(node: NodeRecord): Record<string, unknown>;
  /**
   * Restore adapter-owned fields from the serialized payload.
   * `context.nodeId` is the id being reconstructed (for adapter-owned maps).
   */
  deserialize(
    data: Record<string, unknown>,
    context?: { readonly nodeId: string },
  ): Partial<NodeRecord>;
}

export interface NodeRendererTriad {
  readonly svg: NodeSvgRenderer;
  readonly canvas2d: NodeCanvas2dRenderer;
  readonly json: NodeJsonAdapter;
}

export interface ConnectorSvgRenderer {
  drawPath(
    group: SVGGElement,
    connector: ConnectorRecord,
    path: PathGeometry,
    ctx: LocalRenderContext,
  ): void;
}

export interface ConnectorCanvas2dRenderer {
  drawPath(
    ctx: CanvasRenderingContext2D,
    connector: ConnectorRecord,
    path: PathGeometry,
    local: LocalRenderContext,
  ): void;
}

export interface ConnectorJsonAdapter {
  serialize(connector: ConnectorRecord): Record<string, unknown>;
  deserialize(data: Record<string, unknown>): Partial<ConnectorRecord>;
}

export interface ConnectorRendererTriad {
  readonly svg: ConnectorSvgRenderer;
  readonly canvas2d: ConnectorCanvas2dRenderer;
  readonly json: ConnectorJsonAdapter;
}

/** A registrable node type: identity, defaults, ports, palette, and renderers. */
export interface NodeTypeDefinition {
  readonly typeId: string;
  createDefault(partial?: Partial<NodeRecord>): NodeRecord;
  getPorts(node: NodeRecord, ctx?: GetPortsContext): readonly PortDefinition[];
  /**
   * Optional: map a port marker in local space to the outline attachment point
   * (ray from marker toward node center ∩ visible shape outline). When omitted,
   * `port.local` is used as the attachment coordinate.
   */
  projectPortAttachment?(node: NodeRecord, markerLocal: Point): Point;
  /**
   * Optional local-space outward unit normal at an attachment point for routing
   * tangents. When omitted or null, AABB port outward directions are used.
   */
  portOutwardNormal?(node: NodeRecord, attachmentLocal: Point): Point | null;
  /**
   * Optional closed polygon ring in local space for outline-distance hover bands.
   * When omitted, the axis-aligned bounds rectangle is used.
   */
  getOutlineRing?(node: NodeRecord): readonly Point[];
  getBounds?(node: NodeRecord): Rect;
  hitTest?(node: NodeRecord, worldPoint: Point): boolean;
  readonly palette?: PaletteItem;
  readonly renderers: NodeRendererTriad;
  /**
   * When false, create-node factories keep the type template fill/stroke instead
   * of applying document diagram defaults. Content chrome (code-block) sets false.
   */
  readonly useDocumentStyleDefaults?: boolean;
  /**
   * When false, create-node factories keep template width/height (grid-snapped)
   * instead of scaling the dominant side to one major grid.
   */
  readonly scaleTemplateToMajorGrid?: boolean;
  /**
   * When set (typically with `scaleTemplateToMajorGrid === false`), create-node
   * sizes the node to `span × MAJOR_GRID_INTERVAL ×` create-time grid unit on
   * each side (then grid-snaps). Frames use `5`.
   */
  readonly defaultMajorGridSpan?: number;
  /**
   * Stacking policy for z-order. `"frame"` keeps the node in the reserved
   * Frame_Z_Band (below all non-frame nodes and connectors). Omit or
   * `"default"` → ordinary top-of-stack placement.
   */
  readonly stackBand?: "default" | "frame";
  /**
   * When false, selection overlay hides rotation chrome and rotate commands
   * no-op; create forces `rotation: 0`. Omit / true → rotatable.
   */
  readonly supportsRotation?: boolean;
  /**
   * When false, right-press / long-press over the node pans (or ignores menu)
   * instead of opening the shape context menu. Omit / true → menuable.
   * Frames set false so empty frame area remains a pan surface.
   */
  readonly supportsContextMenu?: boolean;
  /**
   * When set, label alignment commands coerce to these values and the Align
   * UI is hidden for selections that include this type. Frames lock
   * outside-top-left (`left` / `above`).
   */
  readonly lockLabelAlignment?: {
    readonly align: LabelHorizontalAlign;
    readonly verticalAlign: LabelVerticalAlign;
  };
  /**
   * Optional bounds/style/label overrides for palette thumbnails only (does not
   * affect placed nodes). Useful for flat or transparent templates that would
   * otherwise letterbox to an unreadable size.
   */
  readonly palettePreview?: PalettePreviewOverrides;
  /** Section categories this type opts into. Omit or `[]` = no selection tools. */
  readonly supportedToolCategories?: readonly ToolCategoryId[];
}

/** A registrable connector type: identity, routing, palette, and renderers. */
export interface ConnectorTypeDefinition {
  readonly typeId: string;
  computePath(routing: RoutingContext): PathGeometry;
  createDefault?(partial?: Partial<ConnectorRecord>): ConnectorRecord;
  readonly palette?: PaletteItem;
  readonly renderers: ConnectorRendererTriad;
  /** Section categories this type opts into. Omit or `[]` = no selection tools. */
  readonly supportedToolCategories?: readonly ToolCategoryId[];
}

/** A hit-test result: the topmost node or connector under a world point. */
export type HitTarget =
  | { readonly kind: "node"; readonly nodeId: NodeId }
  | { readonly kind: "connector"; readonly connectorId: ConnectorId };

/** Services a tool receives for each pointer interaction. */
export interface ToolContext {
  readonly engine: IDiagramEngine;
  screenToWorld(screen: Point): Point;
  worldToScreen(world: Point): Point;
  hitTest(world: Point): HitTarget | null;
  hitTestRect(
    rect: Rect,
    doc: DiagramDocument,
  ): { readonly nodeIds: readonly NodeId[]; readonly connectorIds: readonly ConnectorId[] };
  /** Container-local screen point of a pointer/mouse event (double-click included). */
  pointerScreenPoint(event: MouseEvent): Point;
  /** World-space rectangle of the visible viewport (for alignment snap peer search). */
  viewportBounds(): Rect;
}

/** A canvas interaction tool (pointer handlers are optional). */
export interface CanvasTool {
  readonly id: string;
  onPointerDown?(event: PointerEvent, ctx: ToolContext): void;
  onPointerMove?(event: PointerEvent, ctx: ToolContext): void;
  onPointerUp?(event: PointerEvent, ctx: ToolContext): void;
  /** Double-click (e.g. insert a connector waypoint on a segment). */
  onDoubleClick?(event: MouseEvent, ctx: ToolContext): void;
  /** Right-click; return `true` when the tool handled the menu (suppress fallthrough). */
  onContextMenu?(event: MouseEvent, ctx: ToolContext): boolean;
  activate?(ctx: ToolContext): void;
  deactivate?(ctx: ToolContext): void;
}

export interface NodeRegistry {
  register(def: NodeTypeDefinition): void;
  get(typeId: string): NodeTypeDefinition | undefined;
  has(typeId: string): boolean;
  getPaletteItems(): readonly PaletteItem[];
  getBounds(node: NodeRecord): Rect;
  getPorts(node: NodeRecord, ctx?: GetPortsContext): readonly PortDefinition[];
  hitTest(node: NodeRecord, worldPoint: Point): boolean;
}

export interface ConnectorRegistry {
  register(def: ConnectorTypeDefinition): void;
  get(typeId: string): ConnectorTypeDefinition | undefined;
  has(typeId: string): boolean;
  /** Register (or clear) the optional connector-crossing prepare hook. */
  setPrepareConnectorCrossings(fn: PrepareConnectorCrossingsFn | null): void;
  getPrepareConnectorCrossings(): PrepareConnectorCrossingsFn | undefined;
}

export interface ToolRegistry {
  register(tool: CanvasTool): void;
  get(toolId: string): CanvasTool | undefined;
  has(toolId: string): boolean;
  getActiveToolId(): string;
  /** Null when no canvas tools are registered (e.g. `registerBuiltinTools: false`). */
  tryGetActiveToolId(): string | null;
  setActiveToolId(toolId: string): void;

  /** Selection / default contributions (parallel map). Duplicate toolId → throw. */
  registerSelectionTool(tool: SelectionToolDefinition): void;
  getSelectionTool(toolId: string): SelectionToolDefinition | undefined;
  hasSelectionTool(toolId: string): boolean;
  /** Non-default selection tools only. */
  listSelectionTools(): readonly SelectionToolDefinition[];
  /** Default tools only (`isDefaultTool: true`). */
  listDefaultTools(): readonly SelectionToolDefinition[];
}

/** A plugin installs node/connector types and tools into the registries. */
export interface DiagramPlugin {
  readonly id: string;
  install(context: PluginContext): void;
}

/** Inputs for drawing selection overlays (handles, bounding boxes). */
export interface SelectionOverlayContext {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly selection: SelectionState;
  readonly marqueeRect: Rect | null;
  /** When true, hide group AABB + handles (e.g. during group rotate — per-node outlines only). */
  readonly suppressGroupChrome?: boolean;
}

/** Draws selection affordances on top of the scene (both backends). */
export interface SelectionOverlayRenderer {
  renderSvg(worldRoot: SVGGElement, ctx: SelectionOverlayContext): void;
  renderCanvas2d(ctx: CanvasRenderingContext2D, overlay: SelectionOverlayContext): void;
}

/** Inputs for drawing connect-mode port affordances and drag preview. */
export interface ConnectOverlayContext {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly hoveredNodeId: NodeId | null;
  /**
   * Current selection for Touch_Port_Reveal when hover is null and exactly one
   * node is selected. Hover still wins when `hoveredNodeId` is set.
   */
  readonly selection?: SelectionState;
  /** World pointer for hover idle affordances; null skips hover-only idle ports. */
  readonly pointerWorld: Point | null;
  readonly preview: ConnectPreviewState | null;
  /** Retained for diagnostics; SHALL NOT gate overlay drawing. */
  readonly activeToolId?: string;
}

/** Draws connect-mode overlays on top of the scene (both backends). */
export interface ConnectOverlayRenderer {
  renderSvg(worldRoot: SVGGElement, ctx: ConnectOverlayContext): void;
  renderCanvas2d(ctx: CanvasRenderingContext2D, overlay: ConnectOverlayContext): void;
}

/** The registries plus engine handed to `plugin.install`. */
export interface PluginContext {
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly toolRegistry: ToolRegistry;
  readonly uiRegistry: UiContributionRegistry;
  readonly selectionToolUiRegistry: SelectionToolUiRegistry;
  readonly contextMenuRegistry: ContextMenuContributionRegistry;
  readonly fileMenuRegistry: FileMenuContributionRegistry;
  readonly engine: IDiagramEngine;
  registerSelectionOverlay(renderer: SelectionOverlayRenderer): void;
  registerConnectOverlay(renderer: ConnectOverlayRenderer): void;
  /** Extra palette tiles (e.g. Line tool) not backed by a node type. */
  registerPaletteItem(item: PaletteItem): void;
}
