/**
 * Template palette preview — multi-object SVG thumbnail of a Template_Snapshot
 * using the canonical node/connector SVG draw path (same as Svg_Surface).
 *
 * Always returns shape geometry when the snapshot has nodes (or drawable
 * connectors). Never relies on the template display name as a tile icon.
 */

import type { TemplateSnapshot } from "../persistence/templates/types";
import {
  DefaultConnectorRegistry,
  type ConnectorRegistry,
  type LocalRenderContext,
  type NodeRegistry,
} from "../plugins";
import { createEmptyDocument } from "../store";
import { freeEndpoint, isFreeEndpoint, isPortEndpoint, portEndpoint } from "../geometry/endpoints";
import type {
  DiagramDocument,
  GroupMemberRef,
  NodeRecord,
  Rect,
} from "../types";
import { asConnectorId, asGroupId, asNodeId } from "../types";
import { NodeShapeGroup } from "./NodeShapeGroup";
import { PALETTE_SHAPE_FILL_VAR, PALETTE_SHAPE_STROKE_VAR } from "./NodePreview";
import { buildRoutingContext, sortedSceneItemsForRender } from "./scene";
import { computeTransformOverlayRect } from "./transformOverlay";

const SVG_NS = "http://www.w3.org/2000/svg";

const DEFAULT_TILE_SIZE = 48;
const DEFAULT_PADDING = 4;

const PALETTE_PREVIEW_FILL = `var(${PALETTE_SHAPE_FILL_VAR}, #e4e4e7)`;
const PALETTE_PREVIEW_STROKE = `var(${PALETTE_SHAPE_STROKE_VAR}, #52525b)`;

/** Cap drawLocal fidelity; remaining leaves still get geometric rects. */
const FULL_DRAW_LEAF_LIMIT = 8;

export interface TemplatePreviewOptions {
  /** CSS pixel width/height of the preview tile (default 48). */
  readonly size?: number;
  /** World-unit padding around the selection AABB in viewBox (default 4). */
  readonly padding?: number;
  readonly connectorRegistry?: ConnectorRegistry;
}

function asAdapterRecord(payload: unknown): Record<string, unknown> {
  if (valueIsRecord(payload)) {
    return payload;
  }
  return {};
}

function valueIsRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unionRects(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const rect of rects) {
    minX = Math.min(minX, rect.x);
    minY = Math.min(minY, rect.y);
    maxX = Math.max(maxX, rect.x + rect.width);
    maxY = Math.max(maxY, rect.y + rect.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

function previewDocument(snapshot: TemplateSnapshot): DiagramDocument {
  const base = createEmptyDocument();
  // Deep-clone so drawLocal / adapter bind cannot mutate catalog snapshots.
  return {
    ...base,
    nodes: snapshot.nodes.map((entry) => structuredClone(entry.node)),
    connectors: structuredClone(snapshot.connectors),
    groups: structuredClone(snapshot.groups),
  };
}

/**
 * Remap snapshot members to ephemeral ids for one preview render.
 * Prevents adapter maps (image/code-block) and any id-keyed state from
 * colliding across palette tiles that reused the same snapshot-local ids.
 */
function isolateSnapshotForPreview(snapshot: TemplateSnapshot): TemplateSnapshot {
  const prefix = `preview_${crypto.randomUUID()}_`;
  const nodeIdMap = new Map(
    snapshot.nodes.map((entry, index) => [
      entry.node.id,
      asNodeId(`${prefix}n${index}`),
    ] as const),
  );
  const connectorIdMap = new Map(
    snapshot.connectors.map((connector, index) => [
      connector.id,
      asConnectorId(`${prefix}c${index}`),
    ] as const),
  );
  const groupIdMap = new Map(
    snapshot.groups.map((group, index) => [
      group.id,
      asGroupId(`${prefix}g${index}`),
    ] as const),
  );

  const remapRef = (ref: GroupMemberRef): GroupMemberRef | null => {
    if (ref.kind === "node") {
      const id = nodeIdMap.get(ref.id);
      return id === undefined ? null : { kind: "node", id };
    }
    if (ref.kind === "connector") {
      const id = connectorIdMap.get(ref.id);
      return id === undefined ? null : { kind: "connector", id };
    }
    const id = groupIdMap.get(ref.id);
    return id === undefined ? null : { kind: "group", id };
  };

  return {
    nodes: snapshot.nodes.map((entry) => {
      const id = nodeIdMap.get(entry.node.id)!;
      return {
        node: { ...structuredClone(entry.node), id },
        adapterPayload: structuredClone(entry.adapterPayload),
      };
    }),
    connectors: snapshot.connectors.map((connector) => {
      const id = connectorIdMap.get(connector.id)!;
      const remapEnd = (endpoint: typeof connector.source) => {
        if (isFreeEndpoint(endpoint)) return freeEndpoint(endpoint.position);
        if (!isPortEndpoint(endpoint)) return endpoint;
        const mapped = nodeIdMap.get(endpoint.nodeId);
        if (mapped === undefined) return endpoint;
        return portEndpoint(mapped, endpoint.portId);
      };
      return {
        ...structuredClone(connector),
        id,
        source: remapEnd(connector.source),
        target: remapEnd(connector.target),
      };
    }),
    groups: snapshot.groups.map((group) => {
      const id = groupIdMap.get(group.id)!;
      const memberRefs = group.memberRefs
        .map(remapRef)
        .filter((ref): ref is GroupMemberRef => ref !== null);
      return { ...structuredClone(group), id, memberRefs };
    }),
    topLayerRefs: snapshot.topLayerRefs
      .map(remapRef)
      .filter((ref): ref is GroupMemberRef => ref !== null),
  };
}

function bindAdapterPayloads(nodeRegistry: NodeRegistry, snapshot: TemplateSnapshot): void {
  for (const entry of snapshot.nodes) {
    const def = nodeRegistry.get(entry.node.type);
    if (def === undefined) continue;
    try {
      def.renderers.json.deserialize(asAdapterRecord(entry.adapterPayload), {
        nodeId: String(entry.node.id),
      });
    } catch {
      // Preview must not fail the whole tile if one adapter rejects payload.
    }
  }
}

/** Palette thumbs show geometry only — never node label text as the icon. */
function forPaletteThumb(node: NodeRecord): NodeRecord {
  const fillOpacity = node.style.fillOpacity > 0 ? node.style.fillOpacity : 0.2;
  const strokeOpacity = Math.max(node.style.strokeOpacity, 0.75);
  return {
    ...node,
    label: { ...node.label, text: "" },
    style: {
      ...node.style,
      fillOpacity,
      strokeOpacity,
    },
  };
}

function appendFallbackRect(parent: SVGGElement, node: NodeRecord): void {
  const thumb = forPaletteThumb(node);
  const inner = NodeShapeGroup.createSvg(parent, thumb);
  const rect = parent.ownerDocument.createElementNS(SVG_NS, "rect");
  rect.setAttribute("x", "0");
  rect.setAttribute("y", "0");
  rect.setAttribute("width", String(Math.max(1, thumb.bounds.width)));
  rect.setAttribute("height", String(Math.max(1, thumb.bounds.height)));
  rect.setAttribute("fill", thumb.style.fill || PALETTE_PREVIEW_FILL);
  rect.setAttribute("stroke", thumb.style.stroke || PALETTE_PREVIEW_STROKE);
  rect.setAttribute("stroke-width", String(Math.max(1, thumb.style.strokeWidth)));
  rect.setAttribute("fill-opacity", String(thumb.style.fillOpacity));
  rect.setAttribute("stroke-opacity", String(thumb.style.strokeOpacity));
  rect.setAttribute("vector-effect", "non-scaling-stroke");
  inner.appendChild(rect);
}

/**
 * Build a standalone preview SVG of the template snapshot's members.
 *
 * Draws registered nodes (and connectors when routable) with their saved
 * styles/poses via the same local-space SVG path as the canvas. Falls back to
 * simple bounds rects when a type is missing or drawLocal throws. Returns
 * `null` only when the snapshot has nothing to draw.
 */
export function renderTemplatePreviewSvg(
  nodeRegistry: NodeRegistry,
  ownerDocument: Document,
  snapshot: TemplateSnapshot,
  options?: TemplatePreviewOptions,
): SVGSVGElement | null {
  if (snapshot.nodes.length === 0 && snapshot.connectors.length === 0) {
    return null;
  }

  // Fresh ids per render so each save regenerates an independent icon.
  const isolated = isolateSnapshotForPreview(snapshot);
  const nodes = isolated.nodes.map((entry) => entry.node);

  const aabb =
    unionRects(nodes.map((node) => computeTransformOverlayRect(node))) ?? {
      x: 0,
      y: 0,
      width: 80,
      height: 80,
    };

  const pad = options?.padding ?? DEFAULT_PADDING;
  const tile = options?.size ?? DEFAULT_TILE_SIZE;
  const connectorRegistry =
    options?.connectorRegistry ?? new DefaultConnectorRegistry();

  bindAdapterPayloads(nodeRegistry, isolated);
  const document = previewDocument(isolated);
  const localCtx: LocalRenderContext = {
    document,
    nodeRegistry,
    connectorRegistry,
  };

  const svg = ownerDocument.createElementNS(SVG_NS, "svg");
  svg.setAttribute(
    "viewBox",
    `${aabb.x - pad} ${aabb.y - pad} ${aabb.width + 2 * pad} ${aabb.height + 2 * pad}`,
  );
  svg.setAttribute("width", String(tile));
  svg.setAttribute("height", String(tile));
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("data-preview-kind", "template");
  svg.style.pointerEvents = "none";

  const worldRoot = ownerDocument.createElementNS(SVG_NS, "g");
  svg.appendChild(worldRoot);

  let drawnNodes = 0;
  for (const item of sortedSceneItemsForRender(document)) {
    if (item.kind === "connector") {
      const def = connectorRegistry.get(item.connector.type);
      if (def === undefined) continue;
      const routing = buildRoutingContext(document, nodeRegistry, item.connector);
      if (routing === null) continue;
      try {
        const path = def.computePath(routing);
        const group = ownerDocument.createElementNS(SVG_NS, "g");
        group.setAttribute("data-connector-id", String(item.connector.id));
        worldRoot.appendChild(group);
        def.renderers.svg.drawPath(group, item.connector, path, localCtx);
      } catch {
        // Skip broken connectors; nodes still provide the thumb.
      }
      continue;
    }

    const thumb = forPaletteThumb(item.node);
    const def = nodeRegistry.get(item.node.type);
    if (def === undefined || drawnNodes >= FULL_DRAW_LEAF_LIMIT) {
      appendFallbackRect(worldRoot, thumb);
      drawnNodes += 1;
      continue;
    }

    try {
      const inner = NodeShapeGroup.createSvg(worldRoot, thumb);
      def.renderers.svg.drawLocal(inner, thumb, localCtx);
      drawnNodes += 1;
    } catch {
      // Remove a half-built group if drawLocal failed mid-way, then rect fallback.
      const last = worldRoot.lastChild;
      if (last !== null && last instanceof Element && last.getAttribute("data-node-id") === String(item.node.id)) {
        worldRoot.removeChild(last);
      }
      appendFallbackRect(worldRoot, thumb);
      drawnNodes += 1;
    }
  }

  if (worldRoot.childNodes.length === 0) {
    return null;
  }

  return svg;
}
