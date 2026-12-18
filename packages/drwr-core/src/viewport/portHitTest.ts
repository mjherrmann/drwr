/**
 * Shared port hit testing in world space.
 *
 * Ports are resolved to world **Attachment_Point** positions (outline projection
 * when the node type provides `projectPortAttachment`). Interaction pickup
 * respects paint order: a higher-stack node's port claim (including outward
 * start-arrow tips) wins over a lower node's body under the pointer; ports
 * whose attachments are covered by a higher node are ignored (line of sight).
 *
 * Connect / move interaction uses {@link findNearestPortForConnect} so magnets
 * stay screen-constant without swallowing shape interiors at low zoom.
 *
 * Offer-set listing uses {@link GetPortsContext} with Effective_Grid_Unit from
 * the document grid + zoom (same source as shape snap).
 */

import {
  CURSOR_HIT_RADIUS_PX,
  PORT_MAGNET_RADIUS,
  PORT_START_ARROW_CLAIM_PX,
  SHAPE_HOVER_SLOP_PX,
} from "../config";
import {
  boundingBoxOfPoints,
  computeEffectiveGridUnit,
  getTransformedCorners,
  mapLocalToWorld,
  screenSizeToWorld,
} from "../geometry";
import { endpointRefsEqual } from "../geometry/endpoints";
import type { INodeIndex } from "../index/NodeIndex";
import type { ISpatialIndex } from "../index/SpatialIndex";
import type { GetPortsContext, NodeRegistry } from "../plugins";
import {
  isStartArrowPortId,
  outlineEdgeCountFromOffer,
  resolvePortWorldFromRegistry,
} from "../ports";
import { resolvePortAttachmentWorld } from "../render/scene";
import type {
  DiagramDocument,
  EndpointRef,
  NodeId,
  NodeRecord,
  Point,
  PortEndpointRef,
} from "../types";
import { findTopmostNodeInHoverBand, nodeHitTest } from "./hitTest/nodeHitTest";

function offerPortsContext(
  doc: DiagramDocument,
  effectiveGridUnit?: number,
): GetPortsContext {
  return {
    effectiveGridUnit:
      effectiveGridUnit ??
      computeEffectiveGridUnit(doc.grid.gridUnitPx, doc.viewport.zoom),
  };
}
export interface PortHit {
  readonly endpoint: PortEndpointRef;
  readonly position: Point;
  readonly distance: number;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function unitTangent(tangent: Point): Point {
  const len = Math.hypot(tangent.x, tangent.y);
  if (len === 0) return { x: 0, y: -1 };
  return { x: tangent.x / len, y: tangent.y / len };
}

/** Screen-constant port magnet radius in world units. */
export function portMagnetRadiusWorld(zoom: number): number {
  return screenSizeToWorld(PORT_MAGNET_RADIUS, zoom);
}

/** Outward reach used for idle start-arrow connect/hover claim (world). */
export function portStartArrowOutwardWorld(zoom: number): number {
  return screenSizeToWorld(PORT_START_ARROW_CLAIM_PX, zoom);
}

/**
 * Search radius for connect pickup: magnet plus start-arrow tip reach so the
 * pointer can hit the drawn affordance outside the shape perimeter.
 */
export function portConnectSearchRadiusWorld(zoom: number): number {
  return Math.max(portMagnetRadiusWorld(zoom), portStartArrowOutwardWorld(zoom));
}

/** @deprecated Prefer {@link isStartArrowPortId} with outline edge count. */
export function isCardinalStartArrowPortId(portId: string | undefined): boolean {
  return isStartArrowPortId(portId, null);
}

function nodeMinWorldSide(node: NodeRecord): number {
  const aabb = boundingBoxOfPoints(getTransformedCorners(node));
  return Math.min(aabb.width, aabb.height);
}

/**
 * Inward claim when the pointer sits inside the node body. Capped so low zoom
 * does not cover the whole shape interior.
 */
export function portInwardClaimWorld(zoom: number, shapeMinSide: number): number {
  const cursor = screenSizeToWorld(CURSOR_HIT_RADIUS_PX, zoom);
  return Math.min(cursor, shapeMinSide / 3);
}

/**
 * Claim radius for a port when the pointer may sit inside the node body.
 * Outside the body: magnet only for non-cardinal ports; cardinal start-arrow
 * ports expand to cover the drawn tip. Inside: capped to one-third of the
 * smaller world side so center clicks remain move/select.
 */
export function portClaimRadiusWorld(
  zoom: number,
  shapeMinSide: number,
  pointerInsideNode: boolean,
  options: { readonly startArrowPort?: boolean } = {},
): number {
  const magnet = portMagnetRadiusWorld(zoom);
  if (!pointerInsideNode) {
    if (options.startArrowPort === true) {
      return Math.max(magnet, portStartArrowOutwardWorld(zoom));
    }
    return magnet;
  }
  return portInwardClaimWorld(zoom, shapeMinSide);
}

/**
 * Tangent-aligned port pickup: one cursor radius lateral, extending outward from
 * the attachment and only one cursor radius inward (capped at low zoom).
 */
export function portHitWithinClaim(
  pointer: Point,
  attachment: Point,
  tangent: Point,
  zoom: number,
  shapeMinSide: number,
  options: { readonly startArrowPort?: boolean } = {},
): boolean {
  const u = unitTangent(tangent);
  const dx = pointer.x - attachment.x;
  const dy = pointer.y - attachment.y;
  const along = dx * u.x + dy * u.y;
  const perp = Math.abs(dx * u.y - dy * u.x);
  const lateral = screenSizeToWorld(CURSOR_HIT_RADIUS_PX, zoom);
  if (perp > lateral) return false;

  const outward = options.startArrowPort === true
    ? portStartArrowOutwardWorld(zoom)
    : portMagnetRadiusWorld(zoom);
  const inward = portInwardClaimWorld(zoom, shapeMinSide);
  return along >= -inward && along <= outward;
}

function resolvePortHitTangent(
  nodeRegistry: NodeRegistry,
  node: NodeRecord,
  portId: string,
  attachment: Point,
): Point {
  try {
    return resolvePortWorldFromRegistry(nodeRegistry, node, portId).tangent;
  } catch {
    const center = mapLocalToWorld(
      { x: node.bounds.width / 2, y: node.bounds.height / 2 },
      node,
    );
    const dx = attachment.x - center.x;
    const dy = attachment.y - center.y;
    return unitTangent({ x: dx, y: dy });
  }
}

function acceptPortHit(
  hit: PortHit,
  node: NodeRecord,
  worldPoint: Point,
  nodeRegistry: NodeRegistry,
  zoom: number,
  offerPorts: readonly { readonly id: string }[],
): PortHit | null {
  const portId = hit.endpoint.portId;
  if (portId === undefined) return null;
  const attachment = hit.position;
  const tangent = resolvePortHitTangent(nodeRegistry, node, portId, attachment);
  const edgeCount = outlineEdgeCountFromOffer(offerPorts);
  if (
    !portHitWithinClaim(
      worldPoint,
      attachment,
      tangent,
      zoom,
      nodeMinWorldSide(node),
      { startArrowPort: isStartArrowPortId(portId, edgeCount) },
    )
  ) {
    return null;
  }
  return hit;
}

/**
 * True when `a` paints above `b` in node stack order (zIndex, then document index).
 */
export function nodePaintsAbove(
  a: NodeRecord,
  aIndex: number,
  b: NodeRecord,
  bIndex: number,
): boolean {
  return a.zIndex > b.zIndex || (a.zIndex === b.zIndex && aIndex > bIndex);
}

/**
 * Topmost node containing `worldPoint` (ascending zIndex, then document index).
 * Matches node stack order used by scene paint / shape hit testing.
 */
export function findTopmostNodeAt(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  worldPoint: Point,
): NodeRecord | null {
  let best: { readonly node: NodeRecord; readonly index: number } | null = null;
  for (let index = 0; index < doc.nodes.length; index += 1) {
    const node = doc.nodes[index]!;
    if (!nodeHitTest(node, worldPoint, nodeRegistry)) continue;
    if (best === null || nodePaintsAbove(node, index, best.node, best.index)) {
      best = { node, index };
    }
  }
  return best?.node ?? null;
}

function findNodeIndex(doc: DiagramDocument, nodeId: NodeId): number {
  return doc.nodes.findIndex((candidate) => candidate.id === nodeId);
}

/** True when a higher-stack node (other than `owner`) covers the attachment. */
function isAttachmentOccluded(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  owner: NodeRecord,
  attachment: Point,
): boolean {
  const top = findTopmostNodeAt(doc, nodeRegistry, attachment);
  return top !== null && top.id !== owner.id;
}

/**
 * Whether a port may participate in pointer-driven pickup or overlay feedback
 * at `pointerWorld`. The topmost body under the pointer owns the gesture, except
 * a higher-stack owner's outward claim (e.g. start-arrow tip) may sit over a
 * lower body. From empty space, attachments covered by a higher node are out
 * of line of sight.
 */
export function isPortInLineOfSight(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  ownerId: NodeId,
  attachment: Point,
  pointerWorld: Point,
): boolean {
  const ownerIndex = findNodeIndex(doc, ownerId);
  if (ownerIndex < 0) return false;
  const owner = doc.nodes[ownerIndex]!;

  const topAtPointer = findTopmostNodeAt(doc, nodeRegistry, pointerWorld);
  if (topAtPointer !== null) {
    if (topAtPointer.id === ownerId) return true;
    const topIndex = findNodeIndex(doc, topAtPointer.id);
    // Higher-stack start-arrow / port claim over a lower body.
    return nodePaintsAbove(owner, ownerIndex, topAtPointer, topIndex);
  }
  return !isAttachmentOccluded(doc, nodeRegistry, owner, attachment);
}

/** Prefer higher-stack owner, then nearer attachment. */
function isBetterPortCandidate(
  candidate: NodeRecord,
  candidateIndex: number,
  candidateDist: number,
  best: NodeRecord,
  bestIndex: number,
  bestDist: number,
): boolean {
  if (nodePaintsAbove(candidate, candidateIndex, best, bestIndex)) return true;
  if (nodePaintsAbove(best, bestIndex, candidate, candidateIndex)) return false;
  return candidateDist < bestDist;
}

/**
 * Resolve the set of candidate nodes for port proximity checks.
 * When a spatial index is provided, uses queryRange to pre-filter to nearby
 * nodes (O(log n + k)). Falls back to full document scan otherwise.
 *
 * The query rect is expanded generously beyond the port search radius so that:
 * - Nodes whose ports sit on the perimeter (inside the AABB) are always found
 *   when the pointer is within magnet distance of those ports.
 * - Nodes with start-arrow tips extending beyond the AABB are found.
 * - The broadphase never produces false negatives vs. the old linear scan.
 */
function resolveCandidateNodes(
  doc: DiagramDocument,
  worldPoint: Point,
  radius: number,
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): readonly { readonly node: NodeRecord; readonly index: number }[] {
  if (options?.spatialIndex === undefined) {
    // Fallback: linear scan (backward-compatible path).
    return doc.nodes.map((node, index) => ({ node, index }));
  }

  // Use queryRange with a generous expansion. The old linear scan checked all
  // nodes regardless of distance, so the broadphase rect must be large enough
  // to include every node whose perimeter port could be within `radius` of the
  // pointer. Since ports are on the node edge (inside AABB), any node whose
  // AABB intersects a rect of `radius` around the pointer is a valid candidate.
  // We add PORT_START_ARROW_CLAIM_PX (world) for outward arrow tips.
  const arrowOutwardWorld = screenSizeToWorld(PORT_START_ARROW_CLAIM_PX, doc.viewport.zoom);
  const expand = radius + arrowOutwardWorld;
  const entries = options.spatialIndex.queryRange({
    x: worldPoint.x - expand,
    y: worldPoint.y - expand,
    width: expand * 2,
    height: expand * 2,
  });

  const candidates: { readonly node: NodeRecord; readonly index: number }[] = [];
  for (const entry of entries) {
    if (entry.kind !== "node") continue;
    const nodeId = entry.id as NodeId;
    // Always resolve from doc.nodes for correct reference + index
    const index = doc.nodes.findIndex((n) => n.id === nodeId);
    if (index < 0) continue;
    candidates.push({ node: doc.nodes[index]!, index });
  }
  return candidates;
}

export function findNearestPortOnNode(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  worldPoint: Point,
  nodeId: NodeId,
  radius: number,
  effectiveGridUnit?: number,
): PortHit | null {
  const node = doc.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return null;

  const ctx = offerPortsContext(doc, effectiveGridUnit);
  let ports;
  try {
    ports = nodeRegistry.getPorts(node, ctx);
  } catch {
    return null;
  }

  let best: PortHit | null = null;
  for (const port of ports) {
    const position = resolvePortAttachmentWorld(nodeRegistry, node, port.local);
    const dist = distance(worldPoint, position);
    if (dist > radius) continue;
    if (best === null || dist < best.distance) {
      best = { endpoint: { kind: "port" as const, nodeId: node.id, portId: port.id }, position, distance: dist };
    }
  }

  return best;
}

/**
 * Nearest port within `radius`, respecting line of sight. Higher-stack owners
 * win over lower bodies (so outward start-arrow tips remain hittable); among
 * equal stack, nearer attachment wins. Buried attachments are ignored.
 *
 * When `spatialIndex` is provided, uses nearest-neighbor query to narrow the
 * candidate set instead of scanning all document nodes.
 */
export function findNearestPort(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  worldPoint: Point,
  radius: number,
  effectiveGridUnit?: number,
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): PortHit | null {
  const ctx = offerPortsContext(doc, effectiveGridUnit);
  let best: PortHit | null = null;
  let bestNode: NodeRecord | null = null;
  let bestIndex = -1;

  const candidateNodes = resolveCandidateNodes(doc, worldPoint, radius, options);

  for (const { node, index } of candidateNodes) {
    let ports;
    try {
      ports = nodeRegistry.getPorts(node, ctx);
    } catch {
      continue;
    }
    for (const port of ports) {
      const position = resolvePortAttachmentWorld(nodeRegistry, node, port.local);
      if (!isPortInLineOfSight(doc, nodeRegistry, node.id, position, worldPoint)) continue;
      const dist = distance(worldPoint, position);
      if (dist > radius) continue;
      if (
        best === null ||
        bestNode === null ||
        isBetterPortCandidate(node, index, dist, bestNode, bestIndex, best.distance)
      ) {
        best = {
          endpoint: { kind: "port" as const, nodeId: node.id, portId: port.id },
          position,
          distance: dist,
        };
        bestNode = node;
        bestIndex = index;
      }
    }
  }

  return best;
}

/**
 * Nearest port for connect start / move deferral: screen-constant magnet, with
 * an interior rim so low zoom does not cover the whole shape. Higher-stack
 * owners win when their claim covers the pointer over a lower body.
 *
 * When `spatialIndex` is provided, uses nearest-neighbor query to narrow the
 * candidate set instead of scanning all document nodes.
 */
export function findNearestPortForConnect(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  worldPoint: Point,
  zoom: number,
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): PortHit | null {
  const unit = computeEffectiveGridUnit(doc.grid.gridUnitPx, zoom);
  const radius = portConnectSearchRadiusWorld(zoom);
  const ctx = offerPortsContext(doc, unit);
  let best: PortHit | null = null;
  let bestNode: NodeRecord | null = null;
  let bestIndex = -1;

  const candidateNodes = resolveCandidateNodes(doc, worldPoint, radius, options);

  for (const { node, index } of candidateNodes) {
    let ports;
    try {
      ports = nodeRegistry.getPorts(node, ctx);
    } catch {
      continue;
    }
    for (const port of ports) {
      const position = resolvePortAttachmentWorld(nodeRegistry, node, port.local);
      if (!isPortInLineOfSight(doc, nodeRegistry, node.id, position, worldPoint)) continue;
      const dist = distance(worldPoint, position);
      if (dist > radius) continue;
      const candidate: PortHit = {
        endpoint: { kind: "port" as const, nodeId: node.id, portId: port.id },
        position,
        distance: dist,
      };
      if (acceptPortHit(candidate, node, worldPoint, nodeRegistry, zoom, ports) === null) continue;
      if (
        best === null ||
        bestNode === null ||
        isBetterPortCandidate(node, index, dist, bestNode, bestIndex, best.distance)
      ) {
        best = candidate;
        bestNode = node;
        bestIndex = index;
      }
    }
  }

  return best;
}

/**
 * Same rim-aware claim as {@link findNearestPortForConnect}, scoped to one node.
 */
export function findNearestPortOnNodeForConnect(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  worldPoint: Point,
  nodeId: NodeId,
  zoom: number,
): PortHit | null {
  const unit = computeEffectiveGridUnit(doc.grid.gridUnitPx, zoom);
  const hit = findNearestPortOnNode(
    doc,
    nodeRegistry,
    worldPoint,
    nodeId,
    portConnectSearchRadiusWorld(zoom),
    unit,
  );
  if (hit === null) return null;
  const node = doc.nodes.find((candidate) => candidate.id === nodeId);
  if (node === undefined) return hit;
  const ctx = offerPortsContext(doc, unit);
  let ports: readonly { readonly id: string }[] = [];
  try {
    ports = nodeRegistry.getPorts(node, ctx);
  } catch {
    return acceptPortHit(hit, node, worldPoint, nodeRegistry, zoom, []);
  }
  return acceptPortHit(hit, node, worldPoint, nodeRegistry, zoom, ports);
}

function isExcludedEndpoint(
  endpoint: EndpointRef,
  excludeEndpoints: readonly EndpointRef[],
): boolean {
  return excludeEndpoints.some((excluded) => endpointRefsEqual(excluded, endpoint));
}

/**
 * Shape-body port fallback: on the topmost node under the pointer (body or
 * outline hover band), pick the eligible offer-set port whose attachment is
 * closest to `connectionOrigin`. Occluded nodes underneath are ignored.
 */
export function findShapeBodyPortFallback(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  pointerWorld: Point,
  connectionOrigin: Point,
  zoom: number,
  excludeEndpoints: readonly EndpointRef[] = [],
): PortHit | null {
  const slop = screenSizeToWorld(SHAPE_HOVER_SLOP_PX, zoom);
  const top = findTopmostNodeInHoverBand(doc, nodeRegistry, pointerWorld, slop);
  if (top === null) return null;

  const unit = computeEffectiveGridUnit(doc.grid.gridUnitPx, zoom);
  const ctx = offerPortsContext(doc, unit);
  let ports;
  try {
    ports = nodeRegistry.getPorts(top, ctx);
  } catch {
    return null;
  }

  let best: PortHit | null = null;
  for (const port of ports) {
    const endpoint: PortEndpointRef = {
      kind: "port",
      nodeId: top.id,
      portId: port.id,
    };
    if (isExcludedEndpoint(endpoint, excludeEndpoints)) continue;
    const position = resolvePortAttachmentWorld(nodeRegistry, top, port.local);
    const dist = distance(connectionOrigin, position);
    if (best === null || dist < best.distance) {
      best = { endpoint, position, distance: dist };
    }
  }
  return best;
}

/**
 * Drag commit resolve for connect / reconnect: eligible **Port_Claim** first,
 * else shape-body fallback on the top-layer node, else null.
 *
 * When the pointer is inside an excluded port's claim (e.g. the source), returns
 * null — body fallback must not fire while the pointer still claims a port.
 *
 * Preview during drag SHOULD use {@link resolveDragConnectPreviewTarget} instead
 * so body fallback does not snap the rubber-band until drop.
 */
export function resolveDragConnectTarget(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  pointerWorld: Point,
  connectionOrigin: Point,
  zoom: number,
  excludeEndpoints: readonly EndpointRef[] = [],
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): PortHit | null {
  const claim = findNearestPortForConnect(doc, nodeRegistry, pointerWorld, zoom, options);
  if (claim !== null) {
    if (isExcludedEndpoint(claim.endpoint, excludeEndpoints)) return null;
    return claim;
  }
  return findShapeBodyPortFallback(
    doc,
    nodeRegistry,
    pointerWorld,
    connectionOrigin,
    zoom,
    excludeEndpoints,
  );
}

/**
 * Live preview resolve during connect / reconnect drag: eligible **Port_Claim**
 * only. Does not apply **Shape_Body_Port_Fallback** — the preview follows the
 * pointer over shape bodies until commit.
 */
export function resolveDragConnectPreviewTarget(
  doc: DiagramDocument,
  nodeRegistry: NodeRegistry,
  pointerWorld: Point,
  zoom: number,
  excludeEndpoints: readonly EndpointRef[] = [],
  options?: {
    readonly spatialIndex?: ISpatialIndex;
    readonly nodeIndex?: INodeIndex;
  },
): PortHit | null {
  const claim = findNearestPortForConnect(doc, nodeRegistry, pointerWorld, zoom, options);
  if (claim === null) return null;
  if (isExcludedEndpoint(claim.endpoint, excludeEndpoints)) return null;
  return claim;
}
