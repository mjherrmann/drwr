/**
 * Diagram_Surface_Controller — mounts a Render_Backend, grid, and interaction
 * shell on a DOM container. Used by DiagramHost in drwr-react.
 */

import type { IDiagramEngine } from "../engine/types";
import type { DiagramEventType } from "../events";
import { computeCullingRect, unionTransformOverlayAabb } from "../geometry";
import { computeTransformOverlayRect, createRenderBackend } from "../render";
import type { RenderBackend, TransformOverlayRenderContext } from "../render";
import type { NodeId, NodeRecord, RenderBackendKind } from "../types";
import { DefaultHitTester } from "./hitTest/HitTester";
import { GridRenderer } from "./GridRenderer";
import { InteractionController } from "./InteractionController";
import { ViewportController } from "./ViewportController";
import { normalizeWheelDelta, wheelEventPrefersZoom } from "./wheelDelta";

const RERENDER_EVENTS: readonly DiagramEventType[] = [
  "node:added",
  "node:removed",
  "node:moved",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "node:styled",
  "connector:added",
  "connector:removed",
  "connector:styled",
  "connector:zChanged",
  "connector:routingChanged",
  "connector:waypoint:added",
  "connector:waypoint:moved",
  "connector:waypoint:removed",
  "connector:endpoint:changed",
  "viewport:changed",
  "renderBackend:changed",
  "document:loaded",
  "selection:changed",
  "marquee:changed",
  "tool:changed",
  "connectPreview:changed",
  "connectorDefaults:changed",
  "node:hover",
  "hoverPointer:changed",
  "grid:changed",
  "placementPreview:changed",
  "snapGuides:changed",
  "labelEdit:changed",
  "codeBlockEdit:changed",
  "document:defaultsChanged",
  "gesture:preview",
  "history:changed",
];

export class DiagramSurfaceController {
  readonly viewportController: ViewportController;
  readonly gridRenderer: GridRenderer;
  readonly hitTester: DefaultHitTester;
  readonly interactionController: InteractionController;

  private container: HTMLElement | null = null;
  private backend: RenderBackend | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private readonly unsubscribers: Array<() => void> = [];
  /** Pending animation-frame id for coalesced event-driven paints. */
  private rafId: number | null = null;

  constructor(private readonly engine: IDiagramEngine) {
    this.hitTester = new DefaultHitTester(
      engine.pluginHost.nodeRegistry,
      engine.pluginHost.connectorRegistry,
      { spatialIndex: engine.getSpatialIndex() },
    );
    this.viewportController = new ViewportController(engine);
    this.gridRenderer = new GridRenderer();
    this.interactionController = new InteractionController(
      engine,
      this.viewportController,
      this.hitTester,
      engine.pluginHost.toolRegistry,
    );
  }

  mount(container: HTMLElement): void {
    this.unmount();
    this.container = container;
    this.mountBackend(this.engine.getRenderBackendKind());
    this.interactionController.mount(container);
    this.observeResize(container);
    this.subscribeEvents();
    container.addEventListener("wheel", this.onWheel, { passive: false, capture: true });
    this.render();
  }

  unmount(): void {
    this.cancelScheduledRender();
    if (this.container !== null) {
      this.container.removeEventListener("wheel", this.onWheel, { capture: true });
    }
    for (const unsub of this.unsubscribers) unsub();
    this.unsubscribers.length = 0;
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.interactionController.unmount();
    this.backend?.unmount();
    this.backend = null;
    this.container = null;
  }

  render(): void {
    const container = this.container;
    const backend = this.backend;
    if (container === null || backend === null) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    backend.resize(width, height);

    const transform = this.viewportController.getTransform();
    backend.setViewportTransform(transform);

    const cullingRect = computeCullingRect(transform.panX, transform.panY, transform.zoom, width, height);

    const doc = this.engine.documentStore.getDocument();
    this.gridRenderer.render(backend, doc.grid, width, height, transform);
    const { transformOverlay, placementGhost } = this.derivePlacementAndOverlay();
    const snapGuides = this.engine.getSnapGuides();
    const dragPerimeter = this.engine.getDragPerimeter();
    const hasSnapContext = (snapGuides !== null && snapGuides.length > 0) || dragPerimeter !== null;
    const activeToolId = this.activeToolIdForRender();
    backend.renderScene({
      document: doc,
      nodeRegistry: this.engine.pluginHost.nodeRegistry,
      connectorRegistry: this.engine.pluginHost.connectorRegistry,
      selection: this.engine.getSelection(),
      marqueeRect: this.engine.getMarqueeRect(),
      selectionOverlays: this.engine.pluginHost.getSelectionOverlayRenderers(),
      connectOverlays: this.engine.pluginHost.getConnectOverlayRenderers(),
      ...(activeToolId === undefined ? {} : { activeToolId }),
      connectPreview: this.engine.getConnectPreview(),
      hoveredNodeId: this.engine.getHoveredNodeId(),
      hoverPointerWorld: this.engine.getHoverPointerWorld(),
      labelEditTarget: this.engine.getLabelEditTarget(),
      codeBlockEditTarget: this.engine.getCodeBlockEditTarget(),
      hideCodeBlockContent: true,
      cullingRect,
      ...(transformOverlay === undefined ? {} : { transformOverlay }),
      ...(placementGhost === undefined ? {} : { placementGhost }),
      ...(hasSnapContext
        ? {
            snapGuides: {
              guides: snapGuides ?? [],
              ...(dragPerimeter !== null ? { perimeterRect: dragPerimeter } : {}),
            },
          }
        : {}),
      suppressGroupChrome: this.engine.gestureSession.kind === "rotateNodes",
    });
  }

  /**
   * Derive placement ghost and/or transform overlay for the current frame.
   * A placement preview with a dry-run node draws an in-place shape ghost;
   * rect-only placement (e.g. before an image data URL is ready) falls back to
   * the dashed AABB. Otherwise an active move / scale / resize gesture supplies
   * the transforming node's AABB (or the selection union for group move/resize).
   * Rotation keeps the oriented selection overlay only (no dashed AABB).
   */
  private activeToolIdForRender(): string | undefined {
    return this.engine.pluginHost.toolRegistry.tryGetActiveToolId() ?? undefined;
  }

  private derivePlacementAndOverlay(): {
    readonly transformOverlay?: TransformOverlayRenderContext;
    readonly placementGhost?: NodeRecord;
  } {
    const preview = this.engine.getPlacementPreview();
    if (preview !== null) {
      if (preview.node !== undefined) {
        return { placementGhost: preview.node };
      }
      return { transformOverlay: { rect: preview.rect, snapped: preview.snapped } };
    }

    const gesture = this.engine.gestureSession;
    const kind = gesture.kind;
    const doc = this.engine.documentStore.getDocument();

    if (kind === "moveNodes" || kind === "resizeNodes") {
      const selectedIds = new Set(this.engine.getSelection().nodeIds);
      const selectedNodes = doc.nodes.filter((node) => selectedIds.has(node.id));
      if (selectedNodes.length === 0) return {};
      return {
        transformOverlay: {
          rect: unionTransformOverlayAabb(selectedNodes),
          snapped: doc.grid.snapEnabled,
        },
      };
    }

    if (kind !== "moveNode" && kind !== "scaleNode" && kind !== "resizeNode") {
      return {};
    }
    const targetId = gesture.targetId;
    if (targetId === null) return {};

    const node = doc.nodes.find((candidate) => candidate.id === (targetId as NodeId));
    if (node === undefined) return {};

    return {
      transformOverlay: {
        rect: computeTransformOverlayRect(node),
        snapped: doc.grid.snapEnabled,
      },
    };
  }

  private mountBackend(kind: RenderBackendKind): void {
    const container = this.container;
    if (container === null) return;
    this.backend?.unmount();
    this.backend = createRenderBackend(kind);
    this.backend.mount(container);
  }

  private observeResize(container: HTMLElement): void {
    if (typeof ResizeObserver === "undefined") return;
    this.resizeObserver = new ResizeObserver(() => this.scheduleRender());
    this.resizeObserver.observe(container);
  }

  private subscribeEvents(): void {
    for (const event of RERENDER_EVENTS) {
      const handler = (): void => {
        if (event === "renderBackend:changed") {
          this.mountBackend(this.engine.getRenderBackendKind());
        }
        this.scheduleRender();
      };
      this.engine.eventBus.on(event, handler);
      this.unsubscribers.push(() => this.engine.eventBus.off(event, handler));
    }
  }

  /**
   * Coalesce event-driven paints to at most one scene pass per animation frame.
   * Multi-node gestures emit many `node:*` events per pointermove; without this,
   * each emission rebuilds the full scene synchronously.
   */
  private scheduleRender(): void {
    if (this.rafId !== null) return;
    if (typeof requestAnimationFrame === "undefined") {
      this.render();
      return;
    }
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.render();
    });
  }

  private cancelScheduledRender(): void {
    if (this.rafId === null) return;
    if (typeof cancelAnimationFrame !== "undefined") {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private readonly onWheel = (event: WheelEvent): void => {
    const container = this.container;
    if (container === null) return;
    // Host-mounted UI (e.g. distribute button) owns its own wheel; capture
    // would otherwise steal the event and zoom/pan before the control runs.
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("[data-consume-wheel]") !== null
    ) {
      return;
    }
    // Always consume wheel so the page never scrolls under the canvas.
    event.preventDefault();
    event.stopPropagation();
    const rect = container.getBoundingClientRect();
    const screenPoint = {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
    if (wheelEventPrefersZoom(event)) {
      this.viewportController.zoomAtWheel(screenPoint, event.deltaY);
    } else {
      const { dx, dy } = normalizeWheelDelta(event, {
        pageHeightPx: container.clientHeight,
      });
      // Natural scroll: finger/content moves with delta; pan opposite.
      this.viewportController.panByScreenDelta(-dx, -dy);
    }
    this.render();
  };
}
