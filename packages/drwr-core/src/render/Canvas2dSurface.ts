/**
 * Canvas2dSurface — Canvas 2D Render_Backend.
 *
 * Mounts a `<canvas>`, applies the viewport transform via `setTransform`, and
 * draws grid-less scene content in the same z-order as the SVG surface, wrapping
 * each node in Node_Shape_Group's `beginCanvas` / `endCanvas`. The drawing pass is
 * exposed via {@link Canvas2dSurface.renderToContext} so it can be exercised with
 * an injected 2D context in tests (jsdom has no real canvas context).
 */

import type { ViewportTransform } from "../geometry";
import { screenSizeToWorld } from "../geometry/viewport";
import type { ConnectOverlayContext, LocalRenderContext } from "../plugins";
import { PLACEMENT_GHOST_OPACITY } from "../config";
import { enumerateGridSegments, gridLineStyle } from "./gridDraw";
import { NodeShapeGroup } from "./NodeShapeGroup";
import { prepareConnectorCrossingStrokes } from "./prepareConnectorCrossings";
import { buildRoutingContext, sortedSceneItemsForRender } from "./scene";
import { shouldHideConnectorForConnectPreview } from "../events/eventMap";
import { shouldShowConnectOverlay } from "./portReveal";
import { PERIMETER_GUIDE_STYLE, SNAP_GUIDE_STYLE, TRANSFORM_OVERLAY_STYLE } from "./transformOverlay";
import type {
  GridRenderContext,
  RenderBackend,
  SceneRenderContext,
  SnapGuidesRenderContext,
  TransformOverlayRenderContext,
} from "./types";

/** The `TRANSFORM_OVERLAY_STYLE.dash` SVG string parsed into canvas `setLineDash` segments. */
const TRANSFORM_OVERLAY_DASH_SEGMENTS: readonly number[] = TRANSFORM_OVERLAY_STYLE.dash
  .split(/\s+/)
  .map(Number);

/** The `SNAP_GUIDE_STYLE.dash` SVG string parsed into canvas `setLineDash` segments. */
const SNAP_GUIDE_DASH_SEGMENTS: readonly number[] = SNAP_GUIDE_STYLE.dash
  .split(/\s+/)
  .map(Number);

/** The `PERIMETER_GUIDE_STYLE.dash` SVG string parsed into canvas `setLineDash` segments. */
const PERIMETER_GUIDE_DASH_SEGMENTS: readonly number[] = PERIMETER_GUIDE_STYLE.dash
  .split(/\s+/)
  .map(Number);

export interface Canvas2dSurfaceOptions {
  /** Override how the 2D context is obtained (tests may inject a mock). */
  readonly getContext?: (canvas: HTMLCanvasElement) => CanvasRenderingContext2D | null;
}

export class Canvas2dSurface implements RenderBackend {
  readonly kind = "canvas2d" as const;

  private canvas: HTMLCanvasElement | null = null;
  private context: CanvasRenderingContext2D | null = null;
  private transform: ViewportTransform = { panX: 0, panY: 0, zoom: 1 };
  private width = 0;
  private height = 0;
  private lastGridContext: GridRenderContext | null = null;

  constructor(private readonly options: Canvas2dSurfaceOptions = {}) {}

  mount(container: HTMLElement): void {
    const canvas = container.ownerDocument.createElement("canvas");
    // Hit-test the stable host container (InteractionController / drop host), not
    // the canvas — mirrors SvgSurface so HTML5 drag is not disrupted by repaints.
    canvas.style.pointerEvents = "none";
    container.appendChild(canvas);
    this.canvas = canvas;
    const getContext = this.options.getContext ?? ((c) => c.getContext("2d"));
    this.context = getContext(canvas);
  }

  unmount(): void {
    this.canvas?.parentNode?.removeChild(this.canvas);
    this.canvas = null;
    this.context = null;
  }

  setViewportTransform(transform: ViewportTransform): void {
    this.transform = transform;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.canvas !== null) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  renderGrid(ctx: GridRenderContext): void {
    this.lastGridContext = ctx;
  }

  renderScene(ctx: SceneRenderContext): void {
    const context = this.context;
    if (context === null) {
      throw new Error(
        "Canvas2dSurface.renderScene failed: no 2D context is available; mount() the surface on a canvas-capable container first",
      );
    }
    this.renderToContext(context, ctx, this.lastGridContext);
  }

  /** Draw a scene into an explicit 2D context (used by renderScene and by tests). */
  renderToContext(
    context: CanvasRenderingContext2D,
    ctx: SceneRenderContext,
    grid: GridRenderContext | null = this.lastGridContext,
  ): void {
    const { panX, panY, zoom } = this.transform;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, this.width, this.height);
    context.setTransform(zoom, 0, 0, zoom, panX, panY);

    if (grid !== null) {
      for (const segment of enumerateGridSegments(grid)) {
        const style = gridLineStyle(segment.major);
        context.beginPath();
        context.strokeStyle = style.stroke;
        context.lineWidth = style.lineWidth / zoom;
        context.moveTo(segment.x1, segment.y1);
        context.lineTo(segment.x2, segment.y2);
        context.stroke();
      }
    }

    const localCtx: LocalRenderContext = {
      document: ctx.document,
      nodeRegistry: ctx.nodeRegistry,
      connectorRegistry: ctx.connectorRegistry,
      labelEditTarget: ctx.labelEditTarget ?? null,
      codeBlockEditTarget: ctx.codeBlockEditTarget ?? null,
      hideCodeBlockContent: ctx.hideCodeBlockContent === true,
    };

    const crossingStrokes = prepareConnectorCrossingStrokes({
      document: ctx.document,
      nodeRegistry: ctx.nodeRegistry,
      connectorRegistry: ctx.connectorRegistry,
      connectPreview: ctx.connectPreview,
    });

    for (const item of sortedSceneItemsForRender(ctx.document)) {
      if (item.kind === "connector") {
        const { connector } = item;
        if (shouldHideConnectorForConnectPreview(connector.id, ctx.connectPreview)) continue;
        const def = ctx.connectorRegistry.get(connector.type);
        if (def === undefined) continue;
        const routing = buildRoutingContext(ctx.document, ctx.nodeRegistry, connector);
        if (routing === null) continue;
        const path = def.computePath(routing);
        const decorated = crossingStrokes?.get(connector.id);
        const connectorLocal: LocalRenderContext =
          decorated !== undefined
            ? { ...localCtx, connectorDecoratedStroke: decorated }
            : localCtx;
        def.renderers.canvas2d.drawPath(context, connector, path, connectorLocal);
        continue;
      }

      const { node } = item;
      const def = ctx.nodeRegistry.get(node.type);
      if (def === undefined) continue;
      NodeShapeGroup.beginCanvas(context, node);
      def.renderers.canvas2d.drawLocal(context, node, localCtx);
      NodeShapeGroup.endCanvas(context);
    }

    this.drawConnectOverlays(context, ctx);
    this.drawPlacementGhost(context, ctx);
    this.drawTransformOverlay(context, ctx.transformOverlay);
    this.drawSnapGuides(context, ctx.snapGuides, grid);

    if (ctx.selection !== undefined && ctx.selectionOverlays !== undefined) {
      const overlayCtx = {
        document: ctx.document,
        nodeRegistry: ctx.nodeRegistry,
        selection: ctx.selection,
        marqueeRect: ctx.marqueeRect ?? null,
        ...(ctx.suppressGroupChrome ? { suppressGroupChrome: true } : {}),
      };
      for (const overlay of ctx.selectionOverlays) {
        overlay.renderCanvas2d(context, overlayCtx);
      }
    }
  }

  /**
   * Draw connect-mode port affordances and drag preview when a node is hovered
   * or a connection drag is in progress.
   */
  private drawConnectOverlays(
    context: CanvasRenderingContext2D,
    ctx: SceneRenderContext,
  ): void {
    if (ctx.connectOverlays === undefined) return;
    if (
      !shouldShowConnectOverlay(ctx.hoveredNodeId, ctx.selection, ctx.connectPreview)
    ) {
      return;
    }
    const overlayCtx: ConnectOverlayContext = {
      document: ctx.document,
      nodeRegistry: ctx.nodeRegistry,
      hoveredNodeId: ctx.hoveredNodeId ?? null,
      ...(ctx.selection === undefined ? {} : { selection: ctx.selection }),
      pointerWorld: ctx.hoverPointerWorld ?? null,
      preview: ctx.connectPreview ?? null,
      ...(ctx.activeToolId === undefined ? {} : { activeToolId: ctx.activeToolId }),
    };
    for (const overlay of ctx.connectOverlays) {
      overlay.renderCanvas2d(context, overlayCtx);
    }
  }

  /**
   * Draw the dry-run placement ghost at the prospective drop pose.
   * No-op when the render context does not supply a `placementGhost`.
   */
  private drawPlacementGhost(
    context: CanvasRenderingContext2D,
    ctx: SceneRenderContext,
  ): void {
    const node = ctx.placementGhost;
    if (node === undefined) return;
    const def = ctx.nodeRegistry.get(node.type);
    if (def === undefined) return;

    const localCtx: LocalRenderContext = {
      document: ctx.document,
      nodeRegistry: ctx.nodeRegistry,
      connectorRegistry: ctx.connectorRegistry,
      labelEditTarget: ctx.labelEditTarget ?? null,
      codeBlockEditTarget: ctx.codeBlockEditTarget ?? null,
      hideCodeBlockContent: ctx.hideCodeBlockContent === true,
    };

    context.save();
    context.globalAlpha = PLACEMENT_GHOST_OPACITY;
    NodeShapeGroup.beginCanvas(context, node);
    def.renderers.canvas2d.drawLocal(context, node, localCtx);
    NodeShapeGroup.endCanvas(context);
    context.restore();
  }

  /**
   * Stroke the dashed, axis-aligned transform overlay rect in world coordinates.
   * No-op when the render context does not supply a `transformOverlay`.
   */
  private drawTransformOverlay(
    context: CanvasRenderingContext2D,
    overlay: TransformOverlayRenderContext | undefined,
  ): void {
    if (overlay === undefined) return;
    const zoom = this.transform.zoom;
    context.save();
    context.setLineDash(
      TRANSFORM_OVERLAY_DASH_SEGMENTS.map((segment) => screenSizeToWorld(segment, zoom)),
    );
    context.globalAlpha = TRANSFORM_OVERLAY_STYLE.opacity;
    context.strokeStyle = TRANSFORM_OVERLAY_STYLE.stroke;
    context.lineWidth = screenSizeToWorld(TRANSFORM_OVERLAY_STYLE.strokeWidth, zoom);
    context.strokeRect(overlay.rect.x, overlay.rect.y, overlay.rect.width, overlay.rect.height);
    context.restore();
  }

  /**
   * Draw perimeter guides (cyan, always during drag) and snap guides (green,
   * only when snap fires) spanning visible world bounds.
   * Green wins over cyan: perimeter lines that coincide with a snap guide are skipped.
   */
  private drawSnapGuides(
    context: CanvasRenderingContext2D,
    snapGuides: SnapGuidesRenderContext | undefined,
    grid: GridRenderContext | null,
  ): void {
    if (snapGuides === undefined) return;
    const bounds = grid?.visibleWorldBounds;
    if (bounds === undefined) return;

    const zoom = this.transform.zoom;
    const minX = bounds.x;
    const minY = bounds.y;
    const maxX = bounds.x + bounds.width;
    const maxY = bounds.y + bounds.height;

    // Collect snap guide positions for overlap suppression.
    const snapPositions = new Set<string>();
    for (const guide of snapGuides.guides) {
      snapPositions.add(`${guide.axis}:${guide.position}`);
    }

    // --- Perimeter guides (cyan): subject AABB edges, skip if green overlaps ---
    const rect = snapGuides.perimeterRect;
    if (rect !== undefined) {
      context.save();
      context.setLineDash(
        PERIMETER_GUIDE_DASH_SEGMENTS.map((s) => screenSizeToWorld(s, zoom)),
      );
      context.globalAlpha = PERIMETER_GUIDE_STYLE.opacity;
      context.strokeStyle = PERIMETER_GUIDE_STYLE.stroke;
      context.lineWidth = screenSizeToWorld(PERIMETER_GUIDE_STYLE.strokeWidth, zoom);

      const perimeterLines: Array<{ axis: "x" | "y"; position: number }> = [
        { axis: "x", position: rect.x },                // left
        { axis: "x", position: rect.x + rect.width },   // right
        { axis: "y", position: rect.y },                 // top
        { axis: "y", position: rect.y + rect.height },   // bottom
      ];

      for (const line of perimeterLines) {
        if (snapPositions.has(`${line.axis}:${line.position}`)) continue;
        context.beginPath();
        if (line.axis === "x") {
          context.moveTo(line.position, minY);
          context.lineTo(line.position, maxY);
        } else {
          context.moveTo(minX, line.position);
          context.lineTo(maxX, line.position);
        }
        context.stroke();
      }

      context.restore();
    }

    // --- Snap guides (green): only when actual snap fires ---
    if (snapGuides.guides.length === 0) return;

    context.save();
    context.setLineDash(
      SNAP_GUIDE_DASH_SEGMENTS.map((segment) => screenSizeToWorld(segment, zoom)),
    );
    context.globalAlpha = SNAP_GUIDE_STYLE.opacity;
    context.strokeStyle = SNAP_GUIDE_STYLE.stroke;
    context.lineWidth = screenSizeToWorld(SNAP_GUIDE_STYLE.strokeWidth, zoom);

    for (const guide of snapGuides.guides) {
      context.beginPath();
      if (guide.axis === "x") {
        context.moveTo(guide.position, minY);
        context.lineTo(guide.position, maxY);
      } else {
        context.moveTo(minX, guide.position);
        context.lineTo(maxX, guide.position);
      }
      context.stroke();
    }
    context.restore();
  }
}
