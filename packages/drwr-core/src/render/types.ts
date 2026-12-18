/**
 * Render_Backend abstraction.
 *
 * A backend mounts into a container, receives the viewport transform, and draws a
 * scene (nodes and connectors interleaved by zIndex) from the document plus the plugin registries.
 * `SvgSurface` and `Canvas2dSurface` implement this contract identically so the
 * two backends are visually equivalent (Property 8).
 */

import type { ConnectPreviewState, LabelEditTarget } from "../events/eventMap";
import type { SelectionState } from "../engine/types";
import type { SnapGuide, ViewportTransform } from "../geometry";
import type {
  ConnectOverlayRenderer,
  ConnectorRegistry,
  NodeRegistry,
  SelectionOverlayRenderer,
} from "../plugins";
import type { DiagramDocument, NodeId, NodeRecord, Point, Rect, RenderBackendKind } from "../types";

/** Grid drawing inputs shared by both visual backends. */
export interface GridRenderContext {
  /** Effective unit for minor-line spacing (zoom-adaptive). */
  readonly displayGridUnitPx: number;
  /** Persisted base unit (snap ancestry); majors classify against displayGridUnitPx. */
  readonly baseGridUnitPx: number;
  readonly visibleWorldBounds: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
}

/** Transform overlay inputs for the overlay render pass. */
export interface TransformOverlayRenderContext {
  /** World-space axis-aligned bounding box of the transforming node or placement preview. */
  readonly rect: Rect;
  /** True when the displayed pose reflects an applied snap (move/place/resize/rotate). */
  readonly snapped: boolean;
}

/** Ephemeral snap-guide lines for the overlay render pass. */
export interface SnapGuidesRenderContext {
  readonly guides: readonly SnapGuide[];
  /**
   * Subject AABB during a drag gesture. When present, the renderer draws
   * perimeter lines (top/bottom/left/right edges) in cyan spanning the viewport.
   */
  readonly perimeterRect?: Rect;
}

/** Everything a backend needs to draw one frame. */
export interface SceneRenderContext {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly selection?: SelectionState;
  readonly marqueeRect?: Rect | null;
  readonly selectionOverlays?: readonly SelectionOverlayRenderer[];
  readonly connectOverlays?: readonly ConnectOverlayRenderer[];
  readonly activeToolId?: string;
  readonly connectPreview?: ConnectPreviewState | null;
  readonly hoveredNodeId?: NodeId | null;
  /** Pointer world position for local idle connect affordances (near-pointer ports only). */
  readonly hoverPointerWorld?: Point | null;
  readonly transformOverlay?: TransformOverlayRenderContext;
  /** Active snap guides during an in-scope snap gesture (absent when none). */
  readonly snapGuides?: SnapGuidesRenderContext;
  /**
   * Dry-run node drawn at the prospective drop pose during palette / file
   * drag-over. Mutually exclusive with `transformOverlay` for placement.
   */
  readonly placementGhost?: NodeRecord;
  /** Hide multi-select group AABB chrome during group rotate gestures. */
  readonly suppressGroupChrome?: boolean;
  /** Hides the matching canvas label while the DOM inline editor is active. */
  readonly labelEditTarget?: LabelEditTarget | null;
  /** Hides matching code-block canvas text while the DOM editor is active. */
  readonly codeBlockEditTarget?: NodeId | null;
  /** Hide all code-block canvas text when DOM overlays own the content. */
  readonly hideCodeBlockContent?: boolean;
  /** World-space rectangle of the visible viewport area (for viewport culling). */
  readonly cullingRect?: Rect;
}

export interface RenderBackend {
  readonly kind: RenderBackendKind;
  mount(container: HTMLElement): void;
  unmount(): void;
  setViewportTransform(transform: ViewportTransform): void;
  resize(width: number, height: number): void;
  renderGrid(ctx: GridRenderContext): void;
  renderScene(ctx: SceneRenderContext): void;
}
