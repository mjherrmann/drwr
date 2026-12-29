/**
 * Interaction_Controller — routes pointer events to the active CanvasTool.
 *
 * Right-button input is target-only: a hit on a menuable target (node with
 * `supportsContextMenu !== false`, connector, or multi-selection bounds)
 * selects and opens the context menu without panning; empty space and
 * non-menuable nodes (e.g. frames) right-drag pan and never open the menu.
 * Unknown tool ids are ignored without throwing. ToolContext exposes coordinate
 * conversion, hit testing, and the engine (including Gesture_Session).
 */

import type { IDiagramEngine } from "../engine/types";
import {
  LONG_PRESS_MOVE_PX,
  LONG_PRESS_MS,
  SELECT_TOOL_ID,
  SHAPE_HOVER_SLOP_PX,
} from "../config";
import type { ContextMenuRequestedPayload } from "../events";
import { labelAtPathMidpoint, screenSizeToWorld, screenToWorld, worldToScreen } from "../geometry";
import {
  buildRoutingContext,
  computeTransformOverlayRect,
  nodeLabelClientAnchor,
} from "../render";
import {
  isHitInCurrentSelection,
  isPointInMultiNodeSelectionBounds,
  replaceSelectionFromHit,
  resolveSelectionLeafNodes,
} from "../selection/selectionUtils";
import { isLeafInsideLockedUnit } from "../selection/lockGates";
import type { CanvasTool, HitTarget, NodeRegistry, ToolContext, ToolRegistry } from "../plugins";
import type { DiagramDocument, Point, NodeId } from "../types";
import type { HitTester } from "./hitTest/HitTester";
import {
  multiTouchPanDelta,
  multiTouchPinchFactor,
  touchDistance,
  touchMidpoint,
} from "./multiTouchViewport";
import { findTopmostNodeInHoverBand } from "./hitTest/nodeHitTest";
import { findNearestPortForConnect, nodePaintsAbove } from "./portHitTest";
import type { ISpatialIndex } from "../index/SpatialIndex";
import type { INodeIndex } from "../index/NodeIndex";
import type { ViewportController } from "./ViewportController";

/** True when the node type opts into the shape context menu (default true). */
function nodeSupportsContextMenu(
  nodeType: string,
  registry: NodeRegistry,
): boolean {
  return registry.get(nodeType)?.supportsContextMenu !== false;
}

/** True when Space should type / be consumed by a form field, not arm Space pan. */
function isLabelOrFormFocus(target: EventTarget | null): boolean {
  if (target === null || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const contentEditable = target.getAttribute("contenteditable");
  if (contentEditable !== null && contentEditable !== "false") return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Select-mode auxiliary tools (pointer-down order): most specific hit → most generic.
 * First tool that claims (Gesture_Session.begin / exclusive drag) owns the gesture;
 * later tools are not invoked for that pointerdown.
 *
 * 1. endpoint-reconnect — selected connector endpoint chrome
 * 2. connect — port magnets (Touch_Port_Reveal / hover)
 * 3. rotation-handle / resize-handle — selection transform chrome
 * 4. connector-label-offset / waypoint-edit — connector body chrome
 * 5. move-node — shape / group move
 * 6. marquee-select — empty canvas
 */
const SELECT_AUXILIARY_TOOL_IDS = [
  "endpoint-reconnect",
  "connect",
  "rotation-handle",
  "resize-handle",
  "connector-label-offset",
  "waypoint-edit",
  "move-node",
  "marquee-select",
] as const;

function pointerScreenPoint(event: MouseEvent, container: HTMLElement): Point {
  const rect = container.getBoundingClientRect();
  return { x: event.clientX - rect.left, y: event.clientY - rect.top };
}

/**
 * Node under pointer for connect hover: topmost body hit first, except a
 * higher-stack node's port / start-arrow claim over a lower body wins; else
 * nearest line-of-sight port; else outline hover band.
 */
export function resolveHoveredNodeId(
  world: Point,
  hit: HitTarget | null,
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  zoom = 1,
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): NodeId | null {
  const portHit = findNearestPortForConnect(doc, nodeRegistry, world, zoom, options);
  if (hit?.kind === "node") {
    if (portHit !== null && portHit.endpoint.nodeId !== hit.nodeId) {
      const bodyIndex = doc.nodes.findIndex((n) => n.id === hit.nodeId);
      const portIndex = doc.nodes.findIndex((n) => n.id === portHit.endpoint.nodeId);
      const body = bodyIndex >= 0 ? doc.nodes[bodyIndex] : undefined;
      const portOwner = portIndex >= 0 ? doc.nodes[portIndex] : undefined;
      if (
        body !== undefined &&
        portOwner !== undefined &&
        nodePaintsAbove(portOwner, portIndex, body, bodyIndex)
      ) {
        return portHit.endpoint.nodeId;
      }
    }
    return hit.nodeId;
  }
  if (portHit !== null) return portHit.endpoint.nodeId;
  const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, zoom);
  return findTopmostNodeInHoverBand(doc, nodeRegistry, world, slop)?.id ?? null;
}

/** Max gap between two clicks treated as a double-click (pointer-up fallback). */
const DOUBLE_CLICK_MS = 400;
/** Max screen-space movement between two clicks for double-click fallback. */
const DOUBLE_CLICK_MOVE_PX = 10;
/** Dedup window when both `dblclick` and `click` detail=2 fire for one gesture. */
const LABEL_EDIT_DEDUP_MS = 50;

export class InteractionController {
  private container: HTMLElement | null = null;
  private panning = false;
  /** `"right"` is empty-space only; `"space"` is Space+primary pan. */
  private panSource: "right" | "space" | null = null;
  private lastPanScreen: Point | null = null;
  private capturedPointerId: number | null = null;
  /**
   * Right-button pan listens on `window` instead of `setPointerCapture`.
   * Chrome/macOS often releases capture after `contextmenu`, which drops the
   * drag stream and makes right-pan feel like it never engaged.
   */
  private panWindowListening = false;
  /** Same PointerEvent can hit both container and window listeners — handle once. */
  private lastHandledPanEvent: PointerEvent | null = null;
  private hoveredNodeId: NodeId | null = null;
  private lastClickUp: { readonly time: number; readonly screen: Point } | null = null;
  private lastLabelEditDispatchMs = 0;
  /** Active touch pointers → container-local screen points. */
  private readonly activeTouches = new Map<number, Point>();
  /** Two-finger pan/pinch baseline, or null when not in multi-touch mode. */
  private multiTouchSession: { lastMidpoint: Point; lastDistance: number } | null = null;
  /** Touch ids suppressed until lift after multi-touch ends (avoid mid-air tool start). */
  private readonly suppressToolsUntilUp = new Set<number>();
  /** Space modifier held (not Label_Or_Form_Focus). */
  private spaceHeld = false;
  /** Pending touch long-press for context menu. */
  private longPress:
    | {
        readonly pointerId: number;
        readonly startScreen: Point;
        readonly clientX: number;
        readonly clientY: number;
        readonly timerId: ReturnType<typeof setTimeout>;
      }
    | null = null;

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.container === null) return;

    if (event.button === 2) {
      event.preventDefault();
      this.clearLongPress();
      const toolContext = this.createToolContext(this.container);
      const world = toolContext.screenToWorld(toolContext.pointerScreenPoint(event));
      const hit = toolContext.hitTest(world);
      const selection = this.engine.getSelection();
      const doc = this.engine.documentStore.getDocument();

      // Target-only: menuable hits select and skip pan; empty / non-menuable pans.
      if (hit?.kind === "node") {
        const node = doc.nodes.find((candidate) => candidate.id === hit.nodeId);
        if (
          node === undefined ||
          !nodeSupportsContextMenu(node.type, this.engine.pluginHost.nodeRegistry)
        ) {
          this.beginPan("right", event);
          return;
        }
        this.selectHitForContextMenu(hit, selection, doc);
        return;
      }

      if (hit?.kind === "connector") {
        this.selectHitForContextMenu(hit, selection, doc);
        return;
      }

      if (
        isPointInMultiNodeSelectionBounds(world, selection, doc, doc.viewport.zoom)
      ) {
        return;
      }

      this.beginPan("right", event);
      return;
    }

    if (event.button !== 0) return;

    if (event.pointerType === "touch") {
      const screen = pointerScreenPoint(event, this.container);
      this.activeTouches.set(event.pointerId, screen);
      if (this.suppressToolsUntilUp.has(event.pointerId)) {
        return;
      }
      if (this.activeTouches.size >= 2) {
        this.clearLongPress();
        if (this.engine.gestureSession.isActive()) {
          this.engine.cancelGesture();
        }
        this.refreshMultiTouchSession();
        return;
      }
    }

    if (this.multiTouchSession !== null) return;

    // Space+primary pan: do not start tools (Requirement 4.1–4.2). Mid-tool Space
    // cannot convert an already-active gesture (Requirement 4.4).
    if (this.spaceHeld && !this.engine.gestureSession.isActive()) {
      event.preventDefault();
      this.clearLongPress();
      this.beginPan("space", event);
      return;
    }

    // Touch: always suppress browser scroll/callout before tools run. Tool claim is
    // Gesture_Session only — not defaultPrevented — so this does not starve move-node.
    if (event.pointerType === "touch") {
      event.preventDefault();
    }

    const toolContext = this.createToolContext(this.container);
    if (this.isSelectToolActive()) {
      this.dispatchSelectAuxiliaryTools("onPointerDown", event, toolContext);
      // Rotation/resize handles sit outside the node hit target; skip select
      // click-to-select so the oriented selection overlay stays visible.
      if (this.engine.gestureSession.isActive()) return;
    }
    const activeTool = this.getActiveTool();
    activeTool?.onPointerDown?.(event, toolContext);

    // Arm long-press after tool dispatch so a claimed gesture can cancel it.
    if (event.pointerType === "touch" && !this.engine.gestureSession.isActive()) {
      this.beginLongPress(event);
    }
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.container === null) return;

    if (event.pointerType === "touch" && this.activeTouches.has(event.pointerId)) {
      this.activeTouches.set(event.pointerId, pointerScreenPoint(event, this.container));
    }

    if (this.multiTouchSession !== null && this.activeTouches.size >= 2) {
      this.clearLongPress();
      this.applyMultiTouchMove();
      return;
    }

    if (this.suppressToolsUntilUp.has(event.pointerId)) return;

    this.updateLongPressOnMove(event);

    if (this.panning && this.lastPanScreen !== null) {
      // Container + window both listen during right-pan; the same event must pan once.
      if (this.lastHandledPanEvent === event) return;
      this.lastHandledPanEvent = event;
      if (
        this.capturedPointerId !== null &&
        event.pointerId !== this.capturedPointerId
      ) {
        return;
      }
      // macOS often omits pointerup after contextmenu; buttons clearing ends the pan.
      if (
        this.panSource === "right" &&
        event.pointerType === "mouse" &&
        (event.buttons & 2) === 0
      ) {
        this.endPan(event);
        return;
      }
      const dx = event.clientX - this.lastPanScreen.x;
      const dy = event.clientY - this.lastPanScreen.y;
      this.viewportController.panByScreenDelta(dx, dy);
      this.lastPanScreen = { x: event.clientX, y: event.clientY };
      return;
    }

    const toolContext = this.createToolContext(this.container);
    const activeTool = this.getActiveTool();
    activeTool?.onPointerMove?.(event, toolContext);
    this.dispatchSelectAuxiliaryTools("onPointerMove", event, toolContext);
    this.updateHover(toolContext, event);
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (this.container === null) return;

    const wasMultiTouch = this.multiTouchSession !== null;
    const wasSuppressed = this.suppressToolsUntilUp.has(event.pointerId);

    if (this.longPress?.pointerId === event.pointerId) {
      this.clearLongPress();
    }

    if (event.pointerType === "touch") {
      this.activeTouches.delete(event.pointerId);
      this.suppressToolsUntilUp.delete(event.pointerId);
      if (this.activeTouches.size < 2) {
        this.endMultiTouchSession();
      } else {
        this.refreshMultiTouchSession();
      }
    }

    if (this.panning) {
      // Container + window both listen during right-pan; end once per event.
      if (this.lastHandledPanEvent === event) return;
      this.lastHandledPanEvent = event;
      this.endPan(event);
      return;
    }

    // Multi-touch / residual fingers after multi-touch: no tool routing.
    if (wasMultiTouch || wasSuppressed || this.multiTouchSession !== null) {
      return;
    }

    const toolContext = this.createToolContext(this.container);
    if (this.isSelectToolActive()) {
      this.dispatchSelectAuxiliaryTools("onPointerUp", event, toolContext);
    }
    const activeTool = this.getActiveTool();
    activeTool?.onPointerUp?.(event, toolContext);
    if (!this.isSelectToolActive()) {
      this.dispatchSelectAuxiliaryTools("onPointerUp", event, toolContext);
    }

    if (event.button === 0) {
      this.tryPointerUpDoubleClickLabelEdit(event, toolContext);
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== "Space" && event.key !== " ") return;
    if (isLabelOrFormFocus(event.target)) return;
    if (event.repeat) return;
    this.spaceHeld = true;
    this.syncPanCursor();
    // Prevent page scroll while Space is armed for pan.
    event.preventDefault();
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code !== "Space" && event.key !== " ") return;
    this.spaceHeld = false;
    if (this.panning && this.panSource === "space") {
      this.endPan(event as unknown as PointerEvent);
    } else {
      this.syncPanCursor();
    }
  };

  private readonly onWindowBlur = (): void => {
    this.spaceHeld = false;
    if (this.panning && this.panSource === "space") {
      this.endPan({
        pointerId: this.capturedPointerId ?? -1,
      } as PointerEvent);
    } else {
      this.syncPanCursor();
    }
    this.clearLongPress();
  };

  /**
   * Fallback when the browser does not synthesize `dblclick` / `click` detail=2
   * (common with pointer-event canvases and some trackpad double-taps).
   */
  private tryPointerUpDoubleClickLabelEdit(event: PointerEvent, toolContext: ToolContext): void {
    const screen = toolContext.pointerScreenPoint(event);
    const now = event.timeStamp;
    const previous = this.lastClickUp;
    this.lastClickUp = { time: now, screen };

    if (previous === null) return;
    if (now - previous.time > DOUBLE_CLICK_MS) return;
    if (Math.hypot(screen.x - previous.screen.x, screen.y - previous.screen.y) > DOUBLE_CLICK_MOVE_PX) {
      return;
    }

    if (this.tryOpenLabelEditor(event, toolContext)) {
      this.lastClickUp = null;
    }
  }

  private readonly onClick = (event: MouseEvent): void => {
    if (event.detail !== 2) return;
    this.handleLabelEditActivation(event);
  };

  private readonly onDoubleClick = (event: MouseEvent): void => {
    this.handleLabelEditActivation(event);
  };

  private handleLabelEditActivation(event: MouseEvent): void {
    if (this.container === null) return;
    const toolContext = this.createToolContext(this.container);
    if (this.tryOpenLabelEditor(event, toolContext)) return;

    const activeTool = this.getActiveTool();
    activeTool?.onDoubleClick?.(event, toolContext);
    if (this.isSelectToolActive()) {
      this.dispatchSelectAuxiliaryDoubleClick(event, toolContext);
    }
  }

  /** Returns true when a label, code-block, or image-select request was emitted. */
  private tryOpenLabelEditor(event: MouseEvent, toolContext: ToolContext): boolean {
    if (this.container === null) return false;

    const now = event.timeStamp;
    if (now - this.lastLabelEditDispatchMs < LABEL_EDIT_DEDUP_MS) return false;

    const world = toolContext.screenToWorld(toolContext.pointerScreenPoint(event));
    const hit = toolContext.hitTest(world);
    const containerRect = this.container.getBoundingClientRect();

    if (hit?.kind === "node") {
      const node = this.engine.documentStore
        .getDocument()
        .nodes.find((candidate) => candidate.id === hit.nodeId);
      if (node !== undefined) {
        this.engine.setSelection({ nodeIds: [hit.nodeId], connectorIds: [], groupIds: [] });

        if (
          isLeafInsideLockedUnit(this.engine.documentStore.getDocument(), {
            kind: "node",
            id: hit.nodeId,
          })
        ) {
          return false;
        }

        if (node.type === "code-block") {
          // Visual AABB (scale/rotate applied) — Base_Bounds alone undersizes resized nodes.
          const worldBounds = computeTransformOverlayRect(node);
          const screen = toolContext.worldToScreen({
            x: worldBounds.x,
            y: worldBounds.y,
          });
          this.engine.eventBus.emit("code-block:editRequested", {
            nodeId: hit.nodeId,
            clientX: screen.x + containerRect.left,
            clientY: screen.y + containerRect.top,
            worldBounds,
          });
          this.lastLabelEditDispatchMs = now;
          event.preventDefault();
          return true;
        }

        if (node.type === "image") {
          this.engine.eventBus.emit("image:selectRequested", {
            nodeId: hit.nodeId,
          });
          this.lastLabelEditDispatchMs = now;
          event.preventDefault();
          return true;
        }

        const anchor = nodeLabelClientAnchor(
          node,
          this.engine.pluginHost.nodeRegistry,
          toolContext.worldToScreen,
          containerRect,
        );
        this.engine.eventBus.emit("label:editRequested", {
          target: { kind: "node", nodeId: hit.nodeId },
          clientX: anchor.clientX,
          clientY: anchor.clientY,
        });
        this.lastLabelEditDispatchMs = now;
        event.preventDefault();
        return true;
      }
    }

    if (hit?.kind === "connector" && !event.altKey) {
      const doc = this.engine.documentStore.getDocument();
      const connector = doc.connectors.find((candidate) => candidate.id === hit.connectorId);
      if (connector !== undefined) {
        this.engine.setSelection({ nodeIds: [], connectorIds: [hit.connectorId], groupIds: [] });
        if (isLeafInsideLockedUnit(doc, { kind: "connector", id: hit.connectorId })) {
          return false;
        }
        const routing = buildRoutingContext(
          doc,
          this.engine.pluginHost.nodeRegistry,
          connector,
        );
        if (routing !== null) {
          const connectorType = this.engine.pluginHost.connectorRegistry.get(connector.type);
          if (connectorType !== undefined) {
            const path = connectorType.computePath(routing);
            const midpoint = labelAtPathMidpoint(path.points);
            if (midpoint !== null) {
              const worldAnchor = {
                x: midpoint.x + (connector.label?.offset?.x ?? 0),
                y: midpoint.y + (connector.label?.offset?.y ?? 0),
              };
              const screen = toolContext.worldToScreen(worldAnchor);
              this.engine.eventBus.emit("label:editRequested", {
                target: { kind: "connector", connectorId: hit.connectorId },
                clientX: screen.x + containerRect.left,
                clientY: screen.y + containerRect.top,
              });
              this.lastLabelEditDispatchMs = now;
              event.preventDefault();
              return true;
            }
          }
        }
      }
    }

    return false;
  }

  private readonly onContextMenu = (event: MouseEvent): void => {
    // Requirement 1.6: always suppress the browser menu, regardless of target.
    event.preventDefault();
    if (this.container === null) return;

    // Empty-space right-pan never opens the diagram menu.
    if (this.panning && this.panSource === "right") return;

    const toolContext = this.createToolContext(this.container);
    // Waypoint delete and other aux secondary-click actions claim first.
    if (this.isSelectToolActive()) {
      for (const toolId of SELECT_AUXILIARY_TOOL_IDS) {
        const tool = this.toolRegistry.get(toolId);
        if (tool !== undefined && tool !== this.getActiveTool()) {
          if (tool.onContextMenu?.(event, toolContext) === true) {
            return;
          }
        }
      }
    }

    const payload = this.resolveContextMenuPayload(event, toolContext);
    if (payload === null) return;

    this.engine.eventBus.emit("contextmenu:requested", payload);
  };

  private resolveContextMenuPayload(
    event: MouseEvent,
    toolContext: ToolContext,
  ): ContextMenuRequestedPayload | null {
    const world = toolContext.screenToWorld(
      toolContext.pointerScreenPoint(event),
    );
    const hit = toolContext.hitTest(world);
    const selection = this.engine.getSelection();
    const doc = this.engine.documentStore.getDocument();
    const inMultiBounds = isPointInMultiNodeSelectionBounds(
      world,
      selection,
      doc,
      doc.viewport.zoom,
    );

    if (hit?.kind === "node") {
      const node = doc.nodes.find((candidate) => candidate.id === hit.nodeId);
      if (
        node === undefined ||
        !nodeSupportsContextMenu(node.type, this.engine.pluginHost.nodeRegistry)
      ) {
        return null;
      }
      return {
        kind: "node",
        nodeId: hit.nodeId,
        clientX: event.clientX,
        clientY: event.clientY,
      };
    }

    if (hit?.kind === "connector") {
      return {
        kind: "connector",
        connectorId: hit.connectorId,
        clientX: event.clientX,
        clientY: event.clientY,
      };
    }

    if (inMultiBounds) {
      const nodeId =
        selection.nodeIds[0] ?? resolveSelectionLeafNodes(selection, doc)[0]?.id;
      if (nodeId !== undefined) {
        return {
          kind: "node",
          nodeId,
          clientX: event.clientX,
          clientY: event.clientY,
        };
      }
    }

    return null;
  }

  private selectHitForContextMenu(
    hit: HitTarget,
    selection: ReturnType<IDiagramEngine["getSelection"]>,
    doc: DiagramDocument,
  ): void {
    const topLayerCount =
      selection.nodeIds.length +
      selection.connectorIds.length +
      selection.groupIds.length;
    if (!(topLayerCount > 1 && isHitInCurrentSelection(hit, selection, doc))) {
      this.engine.setSelection(replaceSelectionFromHit(hit, doc));
    }
  }

  constructor(
    private readonly engine: IDiagramEngine,
    private readonly viewportController: ViewportController,
    private readonly hitTester: HitTester,
    private readonly toolRegistry: ToolRegistry,
  ) {}

  mount(container: HTMLElement): void {
    if (this.container !== null) {
      this.unmount();
    }
    this.container = container;
    container.addEventListener("pointerdown", this.onPointerDown);
    container.addEventListener("pointermove", this.onPointerMove);
    container.addEventListener("pointerup", this.onPointerUp);
    container.addEventListener("pointercancel", this.onPointerUp);
    container.addEventListener("click", this.onClick);
    container.addEventListener("dblclick", this.onDoubleClick);
    container.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onWindowBlur);
  }

  unmount(): void {
    if (this.container === null) return;
    this.container.removeEventListener("pointerdown", this.onPointerDown);
    this.container.removeEventListener("pointermove", this.onPointerMove);
    this.container.removeEventListener("pointerup", this.onPointerUp);
    this.container.removeEventListener("pointercancel", this.onPointerUp);
    this.container.removeEventListener("click", this.onClick);
    this.container.removeEventListener("dblclick", this.onDoubleClick);
    this.container.removeEventListener("contextmenu", this.onContextMenu);
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onWindowBlur);
    this.clearLongPress();
    this.detachPanWindowListeners();
    if (this.container !== null) {
      delete this.container.dataset.pan;
    }
    this.container = null;
    this.panning = false;
    this.panSource = null;
    this.spaceHeld = false;
    this.lastPanScreen = null;
    this.capturedPointerId = null;
    this.lastClickUp = null;
    this.lastLabelEditDispatchMs = 0;
    this.activeTouches.clear();
    this.multiTouchSession = null;
    this.suppressToolsUntilUp.clear();
  }

  private touchPair(): [Point, Point] | null {
    if (this.activeTouches.size < 2) return null;
    const points = [...this.activeTouches.values()];
    return [points[0]!, points[1]!];
  }

  private refreshMultiTouchSession(): void {
    const pair = this.touchPair();
    if (pair === null) {
      this.multiTouchSession = null;
      return;
    }
    this.multiTouchSession = {
      lastMidpoint: touchMidpoint(pair[0], pair[1]),
      lastDistance: touchDistance(pair[0], pair[1]),
    };
  }

  private endMultiTouchSession(): void {
    if (this.multiTouchSession === null) return;
    for (const id of this.activeTouches.keys()) {
      this.suppressToolsUntilUp.add(id);
    }
    this.multiTouchSession = null;
  }

  private applyMultiTouchMove(): void {
    const session = this.multiTouchSession;
    const pair = this.touchPair();
    if (session === null || pair === null) return;

    const nextMidpoint = touchMidpoint(pair[0], pair[1]);
    const nextDistance = touchDistance(pair[0], pair[1]);
    const { dx, dy } = multiTouchPanDelta(session.lastMidpoint, nextMidpoint);
    this.viewportController.panByScreenDelta(dx, dy);
    const factor = multiTouchPinchFactor(session.lastDistance, nextDistance);
    if (factor !== 1) {
      this.viewportController.zoomAtScreenPoint(nextMidpoint, factor);
    }
    this.multiTouchSession = {
      lastMidpoint: nextMidpoint,
      lastDistance: nextDistance,
    };
  }

  createToolContext(container: HTMLElement): ToolContext {
    const transform = this.viewportController.getTransform();
    return {
      engine: this.engine,
      screenToWorld: (screen: Point) => screenToWorld(screen, transform),
      worldToScreen: (world: Point) => worldToScreen(world, transform),
      hitTest: (world: Point): HitTarget | null =>
        this.hitTester.hitTest(world, this.engine.documentStore.getDocument()),
      hitTestRect: (rect, doc) => this.hitTester.hitTestRect(rect, doc),
      pointerScreenPoint: (event: MouseEvent) => this.screenPointFromEvent(event, container),
      viewportBounds: () => {
        const { width, height } = container.getBoundingClientRect();
        const topLeft = screenToWorld({ x: 0, y: 0 }, transform);
        const bottomRight = screenToWorld({ x: width, y: height }, transform);
        return {
          x: topLeft.x,
          y: topLeft.y,
          width: bottomRight.x - topLeft.x,
          height: bottomRight.y - topLeft.y,
        };
      },
    };
  }

  /** Screen point in container-local coordinates for tests and tools. */
  screenPointFromEvent(event: MouseEvent, container: HTMLElement): Point {
    return pointerScreenPoint(event, container);
  }

  private readActiveToolId(): string | null {
    return this.toolRegistry.tryGetActiveToolId();
  }

  private isSelectToolActive(): boolean {
    return this.readActiveToolId() === SELECT_TOOL_ID;
  }

  private getActiveTool(): CanvasTool | undefined {
    const toolId = this.readActiveToolId();
    if (toolId === null) return undefined;
    return this.toolRegistry.get(toolId);
  }

  private dispatchSelectAuxiliaryTools(
    phase: "onPointerDown" | "onPointerMove" | "onPointerUp",
    event: PointerEvent,
    ctx: ToolContext,
  ): void {
    if (!this.isSelectToolActive()) return;
    for (const toolId of SELECT_AUXILIARY_TOOL_IDS) {
      if (phase === "onPointerDown" && this.engine.gestureSession.isActive()) {
        break;
      }
      const tool = this.toolRegistry.get(toolId);
      if (tool !== undefined && tool !== this.getActiveTool()) {
        tool[phase]?.(event, ctx);
      }
      // First Gesture_Session claimant owns the pointer. Do not treat
      // defaultPrevented as a claim — touch scroll suppression uses preventDefault
      // before tools run, and that must not stop move-node / resize / connect.
      if (phase === "onPointerDown" && this.engine.gestureSession.isActive()) {
        break;
      }
    }
  }

  private dispatchSelectAuxiliaryDoubleClick(event: MouseEvent, ctx: ToolContext): void {
    for (const toolId of SELECT_AUXILIARY_TOOL_IDS) {
      const tool = this.toolRegistry.get(toolId);
      if (tool !== undefined && tool !== this.getActiveTool()) {
        tool.onDoubleClick?.(event, ctx);
      }
    }
  }

  private beginPan(source: "right" | "space", event: PointerEvent): void {
    if (this.container === null) return;
    this.panning = true;
    this.panSource = source;
    this.lastPanScreen = { x: event.clientX, y: event.clientY };
    this.capturedPointerId = event.pointerId;
    this.syncPanCursor();
    if (source === "right") {
      // Window listeners survive macOS/Chrome releasing capture after contextmenu.
      this.attachPanWindowListeners();
      return;
    }
    this.container.setPointerCapture(event.pointerId);
  }

  private attachPanWindowListeners(): void {
    if (this.panWindowListening) return;
    this.panWindowListening = true;
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerUp);
  }

  private detachPanWindowListeners(): void {
    if (!this.panWindowListening) return;
    this.panWindowListening = false;
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("pointercancel", this.onPointerUp);
  }

  private syncPanCursor(): void {
    if (this.container === null) return;
    if (this.panning) {
      this.container.dataset.pan = "active";
    } else if (this.spaceHeld) {
      this.container.dataset.pan = "armed";
    } else {
      delete this.container.dataset.pan;
    }
  }

  private endPan(event: PointerEvent): void {
    this.panning = false;
    this.panSource = null;
    this.lastPanScreen = null;
    this.detachPanWindowListeners();
    if (this.container !== null && this.capturedPointerId !== null) {
      try {
        this.container.releasePointerCapture(this.capturedPointerId);
      } catch {
        // Pointer may already be released.
      }
    }
    this.capturedPointerId = null;
    this.lastHandledPanEvent = null;
    this.syncPanCursor();
    void event;
  }

  private beginLongPress(event: PointerEvent): void {
    if (this.container === null) return;
    this.clearLongPress();
    const toolContext = this.createToolContext(this.container);
    const screen = toolContext.pointerScreenPoint(event);
    // Arm only when a menuable hit exists (empty space never opens a menu).
    const payload = this.resolveContextMenuPayload(event, toolContext);
    if (payload === null) return;

    const pointerId = event.pointerId;
    const clientX = event.clientX;
    const clientY = event.clientY;
    const timerId = setTimeout(() => {
      if (this.longPress === null || this.longPress.pointerId !== pointerId) return;
      this.longPress = null;
      if (this.container === null) return;
      if (this.multiTouchSession !== null) return;

      const ctx = this.createToolContext(this.container);
      const fired = this.resolveContextMenuPayload(
        {
          clientX,
          clientY,
        } as MouseEvent,
        ctx,
      );
      if (fired === null) return;

      // Select target before menu (Requirement 5.3), matching right-click.
      if (fired.kind === "node") {
        this.engine.setSelection(
          replaceSelectionFromHit(
            { kind: "node", nodeId: fired.nodeId },
            this.engine.documentStore.getDocument(),
          ),
        );
      } else {
        this.engine.setSelection(
          replaceSelectionFromHit(
            { kind: "connector", connectorId: fired.connectorId },
            this.engine.documentStore.getDocument(),
          ),
        );
      }
      if (this.engine.gestureSession.isActive()) {
        this.engine.cancelGesture();
      }
      this.engine.eventBus.emit("contextmenu:requested", fired);
    }, LONG_PRESS_MS);

    this.longPress = {
      pointerId,
      startScreen: screen,
      clientX,
      clientY,
      timerId,
    };
  }

  private updateLongPressOnMove(event: PointerEvent): void {
    if (this.longPress === null || event.pointerId !== this.longPress.pointerId) return;
    if (this.container === null) return;
    const screen = pointerScreenPoint(event, this.container);
    const distance = Math.hypot(
      screen.x - this.longPress.startScreen.x,
      screen.y - this.longPress.startScreen.y,
    );
    if (distance > LONG_PRESS_MOVE_PX) {
      this.clearLongPress();
    }
  }

  private clearLongPress(): void {
    if (this.longPress === null) return;
    clearTimeout(this.longPress.timerId);
    this.longPress = null;
  }

  private updateHover(toolContext: ToolContext, event: PointerEvent): void {
    if (this.panning) return;

    const world = toolContext.screenToWorld(toolContext.pointerScreenPoint(event));
    const hit = toolContext.hitTest(world);
    const doc = this.engine.documentStore.getDocument();
    const nodeId = resolveHoveredNodeId(
      world,
      hit,
      doc,
      this.engine.pluginHost.nodeRegistry,
      doc.viewport.zoom,
      {
        spatialIndex: this.engine.getSpatialIndex(),
        nodeIndex: this.engine.getNodeIndex(),
      },
    );

    if (nodeId !== null) {
      this.engine.setHoverPointerWorld(world);
    } else {
      this.engine.setHoverPointerWorld(null);
    }

    if (nodeId === this.hoveredNodeId) {
      if (nodeId !== null) {
        this.engine.eventBus.emit("hoverPointer:changed", { pointerWorld: world });
      }
      return;
    }

    this.hoveredNodeId = nodeId;
    this.engine.setHoveredNodeId(nodeId);
    this.engine.eventBus.emit("node:hover", { nodeId });
  }
}
