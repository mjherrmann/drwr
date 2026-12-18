/**
 * SvgSurface — SVG Render_Backend.
 *
 * Mounts an `<svg>` with a `<g data-world-root>` that receives the viewport
 * transform. Each node renders as nested `<g>` groups via Node_Shape_Group before
 * the plugin's `drawLocal` runs; nodes and connectors draw interleaved by `zIndex`.
 */

import type { ViewportTransform } from "../geometry";
import { screenSizeToWorld } from "../geometry/viewport";
import type { ConnectOverlayContext, LocalRenderContext } from "../plugins";
import { PLACEMENT_GHOST_OPACITY } from "../config";
import { enumerateGridSegments, gridLineStrokeAttr } from "./gridDraw";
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

const SVG_NS = "http://www.w3.org/2000/svg";

export class SvgSurface implements RenderBackend {
  readonly kind = "svg" as const;

  private svg: SVGSVGElement | null = null;
  private worldRoot: SVGGElement | null = null;
  private gridRoot: SVGGElement | null = null;
  private transform: ViewportTransform = { panX: 0, panY: 0, zoom: 1 };
  private lastGridContext: GridRenderContext | null = null;

  mount(container: HTMLElement): void {
    const doc = container.ownerDocument;
    const svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", "100%");
    svg.setAttribute("height", "100%");
    // Keep scene paint inside the surface box (SVG overflow defaults to visible).
    svg.style.overflow = "hidden";
    // Hit-test the stable host container, not SVG children. Full scene rebuilds
    // during palette drag would otherwise fire spurious dragleave and cancel drop.
    svg.style.pointerEvents = "none";

    const gridRoot = doc.createElementNS(SVG_NS, "g");
    gridRoot.setAttribute("data-grid-root", "true");

    const worldRoot = doc.createElementNS(SVG_NS, "g");
    worldRoot.setAttribute("data-world-root", "true");
    svg.appendChild(gridRoot);
    svg.appendChild(worldRoot);
    container.appendChild(svg);

    this.svg = svg;
    this.gridRoot = gridRoot;
    this.worldRoot = worldRoot;
    this.applyViewportTransform();
  }

  unmount(): void {
    this.svg?.parentNode?.removeChild(this.svg);
    this.svg = null;
    this.gridRoot = null;
    this.worldRoot = null;
    this.lastGridContext = null;
  }

  setViewportTransform(transform: ViewportTransform): void {
    this.transform = transform;
    this.applyViewportTransform();
  }

  resize(width: number, height: number): void {
    if (this.svg === null) return;
    this.svg.setAttribute("width", String(width));
    this.svg.setAttribute("height", String(height));
  }

  renderGrid(ctx: GridRenderContext): void {
    const gridRoot = this.gridRoot;
    if (gridRoot === null) return;
    this.lastGridContext = ctx;
    while (gridRoot.firstChild !== null) {
      gridRoot.removeChild(gridRoot.firstChild);
    }
    this.applyViewportTransform();
    for (const segment of enumerateGridSegments(ctx)) {
      const line = gridRoot.ownerDocument.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(segment.x1));
      line.setAttribute("y1", String(segment.y1));
      line.setAttribute("x2", String(segment.x2));
      line.setAttribute("y2", String(segment.y2));
      line.setAttribute("stroke", gridLineStrokeAttr(segment.major));
      line.setAttribute("stroke-width", String(1 / this.transform.zoom));
      gridRoot.appendChild(line);
    }
  }

  renderScene(ctx: SceneRenderContext): void {
    const worldRoot = this.requireWorldRoot();
    while (worldRoot.firstChild !== null) {
      worldRoot.removeChild(worldRoot.firstChild);
    }
    this.applyViewportTransform();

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
        const group = worldRoot.ownerDocument.createElementNS(SVG_NS, "g");
        group.setAttribute("data-connector-id", String(connector.id));
        worldRoot.appendChild(group);
        const decorated = crossingStrokes?.get(connector.id);
        const connectorLocal: LocalRenderContext =
          decorated !== undefined
            ? { ...localCtx, connectorDecoratedStroke: decorated }
            : localCtx;
        def.renderers.svg.drawPath(group, connector, path, connectorLocal);
        continue;
      }

      const { node } = item;
      const def = ctx.nodeRegistry.get(node.type);
      if (def === undefined) continue;
      const inner = NodeShapeGroup.createSvg(worldRoot, node);
      def.renderers.svg.drawLocal(inner, node, localCtx);
    }

    this.drawConnectOverlays(worldRoot, ctx);
    this.drawPlacementGhost(worldRoot, ctx);
    this.drawTransformOverlay(worldRoot, ctx.transformOverlay);
    this.drawSnapGuides(worldRoot, ctx.snapGuides);

    if (ctx.selection !== undefined && ctx.selectionOverlays !== undefined) {
      const overlayCtx = {
        document: ctx.document,
        nodeRegistry: ctx.nodeRegistry,
        selection: ctx.selection,
        marqueeRect: ctx.marqueeRect ?? null,
        ...(ctx.suppressGroupChrome ? { suppressGroupChrome: true } : {}),
      };
      for (const overlay of ctx.selectionOverlays) {
        overlay.renderSvg(worldRoot, overlayCtx);
      }
    }
  }

  /**
   * Draw connect-mode port affordances and drag preview when a node is hovered
   * or a connection drag is in progress.
   */
  private drawConnectOverlays(worldRoot: SVGGElement, ctx: SceneRenderContext): void {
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
      overlay.renderSvg(worldRoot, overlayCtx);
    }
  }

  /**
   * Draw the dry-run placement ghost at the prospective drop pose.
   * No-op when the render context does not supply a `placementGhost`.
   */
  private drawPlacementGhost(worldRoot: SVGGElement, ctx: SceneRenderContext): void {
    const node = ctx.placementGhost;
    if (node === undefined) return;
    const def = ctx.nodeRegistry.get(node.type);
    if (def === undefined) return;

    const wrapper = worldRoot.ownerDocument.createElementNS(SVG_NS, "g");
    wrapper.setAttribute("data-placement-ghost", "true");
    wrapper.setAttribute("opacity", String(PLACEMENT_GHOST_OPACITY));
    wrapper.setAttribute("pointer-events", "none");
    worldRoot.appendChild(wrapper);

    const localCtx: LocalRenderContext = {
      document: ctx.document,
      nodeRegistry: ctx.nodeRegistry,
      connectorRegistry: ctx.connectorRegistry,
      labelEditTarget: ctx.labelEditTarget ?? null,
      codeBlockEditTarget: ctx.codeBlockEditTarget ?? null,
      hideCodeBlockContent: ctx.hideCodeBlockContent === true,
    };
    const inner = NodeShapeGroup.createSvg(wrapper, node);
    def.renderers.svg.drawLocal(inner, node, localCtx);
  }

  /**
   * Draw the dashed, axis-aligned transform overlay rect in the overlay pass.
   * No-op when the render context does not supply a `transformOverlay`.
   */
  private drawTransformOverlay(
    worldRoot: SVGGElement,
    overlay: TransformOverlayRenderContext | undefined,
  ): void {
    if (overlay === undefined) return;
    const rect = worldRoot.ownerDocument.createElementNS(SVG_NS, "rect");
    rect.setAttribute("data-transform-overlay", "true");
    rect.setAttribute("x", String(overlay.rect.x));
    rect.setAttribute("y", String(overlay.rect.y));
    rect.setAttribute("width", String(overlay.rect.width));
    rect.setAttribute("height", String(overlay.rect.height));
    rect.setAttribute("fill", "none");
    rect.setAttribute("stroke", TRANSFORM_OVERLAY_STYLE.stroke);
    rect.setAttribute(
      "stroke-width",
      String(screenSizeToWorld(TRANSFORM_OVERLAY_STYLE.strokeWidth, this.transform.zoom)),
    );
    const dash = TRANSFORM_OVERLAY_STYLE.dash
      .split(/\s+/)
      .map((segment) => String(screenSizeToWorld(Number(segment), this.transform.zoom)))
      .join(" ");
    rect.setAttribute("stroke-dasharray", dash);
    rect.setAttribute("opacity", String(TRANSFORM_OVERLAY_STYLE.opacity));
    worldRoot.appendChild(rect);
  }

  /**
   * Draw perimeter guides (cyan) and snap guides (green) spanning visible world bounds.
   * Green wins over cyan: perimeter lines that coincide with a snap guide are skipped.
   */
  private drawSnapGuides(
    worldRoot: SVGGElement,
    snapGuides: SnapGuidesRenderContext | undefined,
  ): void {
    if (snapGuides === undefined) return;
    const bounds = this.lastGridContext?.visibleWorldBounds;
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
      const perimStrokeWidth = String(screenSizeToWorld(PERIMETER_GUIDE_STYLE.strokeWidth, zoom));
      const perimDash = PERIMETER_GUIDE_STYLE.dash
        .split(/\s+/)
        .map((s) => String(screenSizeToWorld(Number(s), zoom)))
        .join(" ");

      const perimeterLines: Array<{ axis: "x" | "y"; position: number }> = [
        { axis: "x", position: rect.x },                // left
        { axis: "x", position: rect.x + rect.width },   // right
        { axis: "y", position: rect.y },                 // top
        { axis: "y", position: rect.y + rect.height },   // bottom
      ];

      for (const pl of perimeterLines) {
        if (snapPositions.has(`${pl.axis}:${pl.position}`)) continue;
        const line = worldRoot.ownerDocument.createElementNS(SVG_NS, "line");
        line.setAttribute("data-perimeter-guide", "true");
        if (pl.axis === "x") {
          line.setAttribute("x1", String(pl.position));
          line.setAttribute("y1", String(minY));
          line.setAttribute("x2", String(pl.position));
          line.setAttribute("y2", String(maxY));
        } else {
          line.setAttribute("x1", String(minX));
          line.setAttribute("y1", String(pl.position));
          line.setAttribute("x2", String(maxX));
          line.setAttribute("y2", String(pl.position));
        }
        line.setAttribute("stroke", PERIMETER_GUIDE_STYLE.stroke);
        line.setAttribute("stroke-width", perimStrokeWidth);
        line.setAttribute("stroke-dasharray", perimDash);
        line.setAttribute("opacity", String(PERIMETER_GUIDE_STYLE.opacity));
        worldRoot.appendChild(line);
      }
    }

    // --- Snap guides (green) ---
    if (snapGuides.guides.length === 0) return;

    const strokeWidth = String(screenSizeToWorld(SNAP_GUIDE_STYLE.strokeWidth, zoom));
    const dash = SNAP_GUIDE_STYLE.dash
      .split(/\s+/)
      .map((segment) => String(screenSizeToWorld(Number(segment), zoom)))
      .join(" ");

    for (const guide of snapGuides.guides) {
      const line = worldRoot.ownerDocument.createElementNS(SVG_NS, "line");
      line.setAttribute("data-snap-guide", "true");
      line.setAttribute("data-snap-guide-kind", guide.kind);
      line.setAttribute("data-snap-guide-axis", guide.axis);
      if (guide.axis === "x") {
        line.setAttribute("x1", String(guide.position));
        line.setAttribute("y1", String(minY));
        line.setAttribute("x2", String(guide.position));
        line.setAttribute("y2", String(maxY));
      } else {
        line.setAttribute("x1", String(minX));
        line.setAttribute("y1", String(guide.position));
        line.setAttribute("x2", String(maxX));
        line.setAttribute("y2", String(guide.position));
      }
      line.setAttribute("stroke", SNAP_GUIDE_STYLE.stroke);
      line.setAttribute("stroke-width", strokeWidth);
      line.setAttribute("stroke-dasharray", dash);
      line.setAttribute("opacity", String(SNAP_GUIDE_STYLE.opacity));
      worldRoot.appendChild(line);
    }
  }

  private applyViewportTransform(): void {
    const transform = `translate(${this.transform.panX}, ${this.transform.panY}) scale(${this.transform.zoom})`;
    if (this.gridRoot !== null) {
      this.gridRoot.setAttribute("transform", transform);
    }
    if (this.worldRoot !== null) {
      this.worldRoot.setAttribute("transform", transform);
    }
  }

  private requireWorldRoot(): SVGGElement {
    if (this.worldRoot === null) {
      throw new Error("SvgSurface.renderScene failed: the surface is not mounted; call mount() first");
    }
    return this.worldRoot;
  }
}
