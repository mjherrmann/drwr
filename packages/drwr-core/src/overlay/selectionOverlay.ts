/**
 * Selection overlay — oriented bounding box, resize handles, rotation handle.
 */

import { computeEffectiveGridUnit, screenSizeToWorld } from "../geometry";
import type { SelectionOverlayContext, SelectionOverlayRenderer } from "../plugins/types";
import {
  computeGroupBounds,
  resolveSelectedNodes,
  resolveSelectionLeafNodes,
} from "../selection/selectionUtils";

import {
  groupResizeHandlePositions,
  groupRotationHandlePosition,
  groupRotationHandleTopAnchor,
} from "./groupSelectionGeometry";
import { rotationHandlePosition, rotationHandleTopAnchor } from "../tools/rotationHandleGeometry";
import { RESIZE_HANDLE_SIZE, resizeHandlePositions } from "../tools/resizeHandleGeometry";
import { getSelectionCorners } from "../tools/selectionGeometry";
import { drawRotationHandleCanvas, drawRotationHandleSvg } from "./rotationHandleVisual";
import {
  OVERLAY_HANDLE_FILL_VAR,
  OVERLAY_HANDLE_STROKE_VAR,
  OVERLAY_SELECTION_STROKE_VAR,
  overlayColorAttr,
  readOverlayColor,
} from "../render/overlayColors";
import type { NodeRecord } from "../types";

const SVG_NS = "http://www.w3.org/2000/svg";

/** Screen-pixel stroke for selection chrome (kept constant across zoom). */
const SELECTION_STROKE_WIDTH = 1.5;
const HANDLE_STROKE_WIDTH = 1.5;

/** Derived rendering params computed once per frame from `SelectionOverlayContext`. */
interface OverlayRenderParams {
  readonly zoom: number;
  readonly gridUnit: number;
}

function deriveRenderParams(ctx: SelectionOverlayContext): OverlayRenderParams {
  const zoom = ctx.document.viewport.zoom;
  return {
    zoom,
    gridUnit: computeEffectiveGridUnit(ctx.document.grid.gridUnitPx, zoom),
  };
}

function applyScreenStrokeSvg(element: SVGElement, screenWidth: number): void {
  element.setAttribute("stroke-width", String(screenWidth));
  element.setAttribute("vector-effect", "non-scaling-stroke");
}

function drawHandleSvg(
  parent: SVGGElement,
  point: { x: number; y: number },
  screenRadius: number,
  zoom: number,
): void {
  const radius = screenSizeToWorld(screenRadius, zoom);
  const circle = parent.ownerDocument.createElementNS(SVG_NS, "circle");
  circle.setAttribute("cx", String(point.x));
  circle.setAttribute("cy", String(point.y));
  circle.setAttribute("r", String(radius));
  circle.setAttribute("fill", overlayColorAttr(OVERLAY_HANDLE_FILL_VAR));
  circle.setAttribute("stroke", overlayColorAttr(OVERLAY_HANDLE_STROKE_VAR));
  applyScreenStrokeSvg(circle, HANDLE_STROKE_WIDTH);
  circle.setAttribute("data-selection-handle", "true");
  parent.appendChild(circle);
}

function drawHandleCanvas(
  canvasCtx: CanvasRenderingContext2D,
  point: { x: number; y: number },
  screenRadius: number,
  zoom: number,
): void {
  const radius = screenSizeToWorld(screenRadius, zoom);
  canvasCtx.beginPath();
  canvasCtx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  canvasCtx.fillStyle = readOverlayColor(OVERLAY_HANDLE_FILL_VAR);
  canvasCtx.fill();
  canvasCtx.strokeStyle = readOverlayColor(OVERLAY_HANDLE_STROKE_VAR);
  canvasCtx.lineWidth = screenSizeToWorld(HANDLE_STROKE_WIDTH, zoom);
  canvasCtx.stroke();
}

function drawGroupBoundsSvg(
  worldRoot: SVGGElement,
  groupBounds: { x: number; y: number; width: number; height: number },
  params: OverlayRenderParams,
  showRotation: boolean,
): void {
  const rect = worldRoot.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", String(groupBounds.x));
  rect.setAttribute("y", String(groupBounds.y));
  rect.setAttribute("width", String(groupBounds.width));
  rect.setAttribute("height", String(groupBounds.height));
  rect.setAttribute("fill", "none");
  rect.setAttribute("stroke", overlayColorAttr(OVERLAY_SELECTION_STROKE_VAR));
  applyScreenStrokeSvg(rect, SELECTION_STROKE_WIDTH);
  rect.setAttribute("data-selection-group-box", "true");
  worldRoot.appendChild(rect);

  for (const handle of groupResizeHandlePositions(groupBounds)) {
    drawHandleSvg(worldRoot, handle.point, RESIZE_HANDLE_SIZE, params.zoom);
  }
  if (showRotation) {
    drawRotationHandleSvg(
      worldRoot,
      groupRotationHandlePosition(groupBounds, params.zoom),
      groupRotationHandleTopAnchor(groupBounds),
      params.zoom,
    );
  }
}

function drawGroupBoundsCanvas(
  canvasCtx: CanvasRenderingContext2D,
  groupBounds: { x: number; y: number; width: number; height: number },
  params: OverlayRenderParams,
  showRotation: boolean,
): void {
  canvasCtx.strokeStyle = readOverlayColor(OVERLAY_SELECTION_STROKE_VAR);
  canvasCtx.lineWidth = screenSizeToWorld(SELECTION_STROKE_WIDTH, params.zoom);
  canvasCtx.strokeRect(groupBounds.x, groupBounds.y, groupBounds.width, groupBounds.height);

  for (const handle of groupResizeHandlePositions(groupBounds)) {
    drawHandleCanvas(canvasCtx, handle.point, RESIZE_HANDLE_SIZE, params.zoom);
  }
  if (showRotation) {
    drawRotationHandleCanvas(
      canvasCtx,
      groupRotationHandlePosition(groupBounds, params.zoom),
      groupRotationHandleTopAnchor(groupBounds),
      params.zoom,
    );
  }
}

function drawNodeOutlineSvg(
  worldRoot: SVGGElement,
  node: NodeRecord,
  params: OverlayRenderParams,
): void {
  const corners = getSelectionCorners(node, params.zoom, params.gridUnit);
  const polygon = worldRoot.ownerDocument.createElementNS(SVG_NS, "polygon");
  polygon.setAttribute(
    "points",
    corners.map((c) => `${c.x},${c.y}`).join(" "),
  );
  polygon.setAttribute("fill", "none");
  polygon.setAttribute("stroke", overlayColorAttr(OVERLAY_SELECTION_STROKE_VAR));
  applyScreenStrokeSvg(polygon, SELECTION_STROKE_WIDTH);
  polygon.setAttribute("data-selection-box", "true");
  worldRoot.appendChild(polygon);
}

function drawNodeOutlineCanvas(
  canvasCtx: CanvasRenderingContext2D,
  node: NodeRecord,
  params: OverlayRenderParams,
): void {
  const corners = getSelectionCorners(node, params.zoom, params.gridUnit);
  canvasCtx.beginPath();
  canvasCtx.moveTo(corners[0]!.x, corners[0]!.y);
  for (let i = 1; i < corners.length; i++) {
    canvasCtx.lineTo(corners[i]!.x, corners[i]!.y);
  }
  canvasCtx.closePath();
  canvasCtx.strokeStyle = readOverlayColor(OVERLAY_SELECTION_STROKE_VAR);
  canvasCtx.lineWidth = screenSizeToWorld(SELECTION_STROKE_WIDTH, params.zoom);
  canvasCtx.stroke();
}

function drawSingleNodeHandlesSvg(
  worldRoot: SVGGElement,
  node: NodeRecord,
  params: OverlayRenderParams,
  showRotation: boolean,
): void {
  for (const handle of resizeHandlePositions(node, params.zoom, params.gridUnit)) {
    drawHandleSvg(worldRoot, handle.point, RESIZE_HANDLE_SIZE, params.zoom);
  }
  if (showRotation) {
    drawRotationHandleSvg(
      worldRoot,
      rotationHandlePosition(node, params.zoom, params.gridUnit),
      rotationHandleTopAnchor(node, params.zoom, params.gridUnit),
      params.zoom,
    );
  }
}

function drawSingleNodeHandlesCanvas(
  canvasCtx: CanvasRenderingContext2D,
  node: NodeRecord,
  params: OverlayRenderParams,
  showRotation: boolean,
): void {
  for (const handle of resizeHandlePositions(node, params.zoom, params.gridUnit)) {
    drawHandleCanvas(canvasCtx, handle.point, RESIZE_HANDLE_SIZE, params.zoom);
  }
  if (showRotation) {
    drawRotationHandleCanvas(
      canvasCtx,
      rotationHandlePosition(node, params.zoom, params.gridUnit),
      rotationHandleTopAnchor(node, params.zoom, params.gridUnit),
      params.zoom,
    );
  }
}

/** Hide rotation chrome when any selected leaf has `supportsRotation === false`. */
function selectionSupportsRotation(
  ctx: SelectionOverlayContext,
  leafNodes: readonly NodeRecord[],
): boolean {
  return !leafNodes.some(
    (node) => ctx.nodeRegistry.get(node.type)?.supportsRotation === false,
  );
}

/**
 * Resolve which leaf nodes get per-node outlines and whether unit/group chrome applies.
 *
 * - Pure group unit (`groupIds` only): shared Group_Bounds only — no per-member outlines.
 * - Ephemeral multi-select: per-node outlines + union group bounds.
 * - Mixed top-layer: outlines for non-group units only; union bounds from all leaves.
 */
function resolveChromeNodes(ctx: SelectionOverlayContext): {
  readonly outlineNodes: readonly NodeRecord[];
  readonly leafNodes: readonly NodeRecord[];
  readonly showSingleHandles: boolean;
  readonly showUnitChrome: boolean;
} {
  const selection = ctx.selection;
  const leafNodes = resolveSelectionLeafNodes(selection, ctx.document);
  const pureGroupUnit =
    selection.groupIds.length > 0 &&
    selection.nodeIds.length === 0 &&
    selection.connectorIds.length === 0;

  const outlineNodes = pureGroupUnit
    ? []
    : resolveSelectedNodes(selection, ctx.document.nodes);

  const showSingleHandles =
    outlineNodes.length === 1 &&
    leafNodes.length === 1 &&
    selection.groupIds.length === 0;

  const showUnitChrome =
    leafNodes.length > 0 && (pureGroupUnit || leafNodes.length >= 2);

  return { outlineNodes, leafNodes, showSingleHandles, showUnitChrome };
}

export function createSelectionOverlayRenderer(): SelectionOverlayRenderer {
  return {
    renderSvg(worldRoot, ctx: SelectionOverlayContext): void {
      const params = deriveRenderParams(ctx);
      const { outlineNodes, leafNodes, showSingleHandles, showUnitChrome } =
        resolveChromeNodes(ctx);
      const showRotation = selectionSupportsRotation(ctx, leafNodes);

      for (const node of outlineNodes) {
        drawNodeOutlineSvg(worldRoot, node, params);
        if (showSingleHandles) {
          drawSingleNodeHandlesSvg(worldRoot, node, params, showRotation);
        }
      }

      if (showUnitChrome && !ctx.suppressGroupChrome) {
        drawGroupBoundsSvg(
          worldRoot,
          computeGroupBounds(leafNodes, params.zoom),
          params,
          showRotation,
        );
      }
    },

    renderCanvas2d(canvasCtx: CanvasRenderingContext2D, ctx: SelectionOverlayContext): void {
      const params = deriveRenderParams(ctx);
      const { outlineNodes, leafNodes, showSingleHandles, showUnitChrome } =
        resolveChromeNodes(ctx);
      const showRotation = selectionSupportsRotation(ctx, leafNodes);

      for (const node of outlineNodes) {
        drawNodeOutlineCanvas(canvasCtx, node, params);
        if (showSingleHandles) {
          drawSingleNodeHandlesCanvas(canvasCtx, node, params, showRotation);
        }
      }

      if (showUnitChrome && !ctx.suppressGroupChrome) {
        drawGroupBoundsCanvas(
          canvasCtx,
          computeGroupBounds(leafNodes, params.zoom),
          params,
          showRotation,
        );
      }
    },
  };
}
