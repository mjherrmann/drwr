/**
 * Pure connector-side group discovery and inset spacing.
 *
 * Buckets selected connector endpoints by `(nodeId, side)` on the AABB, or by
 * `(nodeId, outlineEdgeIndex)` when an outline ring is supplied for the node.
 * Outline groups use equal-chord `t` along the straight silhouette edge.
 * Places members with even spacing on the usable span `[inset, 1 - inset]`.
 * No store I/O.
 *
 * When the selection includes node ids, only endpoints on those shapes are
 * redistributed; remote ends on unselected shapes stay put. Connector-only
 * selections (no node ids) still consider both ends.
 *
 * Corner ports (`nw`/`ne`/`se`/`sw`) join both adjacent sides (t = 0 or 1).
 * Outline edge endpoints (t ≈ 0 / 1) join both adjacent outline edges.
 * When one endpoint would receive two patches in one distribute, the larger
 * group wins (tie-break side order n → e → s → w, then outline edge index).
 */

import {
  encodeOutlineEdgePortId,
  encodeParametricPortId,
  isOutlineEdgePortId,
  parseOutlineEdgePortId,
  parseParametricPortId,
  type ParametricPortEdge,
} from "../ports/parametricPortId";
import { markerLocalFromEdgeT, resolvePortDefinition } from "../ports/resolvePortDefinition";
import type { ConnectorId, ConnectorRecord, EndpointRef, NodeId, NodeRecord, Point } from "../types";
import { isPortEndpoint } from "./endpoints";
import {
  closestOutlineEdgeLocation,
  projectMarkerToOutline,
} from "./outlineEdgeLocate";

export type ConnectorEndpointRole = "source" | "target";

export type SideAndT = {
  readonly side: ParametricPortEdge;
  readonly t: number;
};

export type ConnectorSideGroupMember = {
  readonly connectorId: ConnectorId;
  readonly role: ConnectorEndpointRole;
  readonly nodeId: NodeId;
  /** AABB side when `outlineEdgeIndex` is undefined. */
  readonly side: ParametricPortEdge;
  /** When set, member belongs to an outline-edge bucket (equal-chord `t`). */
  readonly outlineEdgeIndex?: number;
  readonly currentT: number;
};

export type ConnectorSideGroup = {
  readonly nodeId: NodeId;
  /** AABB side when `outlineEdgeIndex` is undefined. */
  readonly side: ParametricPortEdge;
  /** When set, group is an outline-edge bucket. */
  readonly outlineEdgeIndex?: number;
  readonly members: readonly ConnectorSideGroupMember[];
};

/** Caller-supplied / geometry-produced endpoint patch for batch updates. */
export type ConnectorEndpointPatchEntry = {
  readonly connectorId: ConnectorId;
  readonly role: ConnectorEndpointRole;
  readonly newEndpoint: EndpointRef;
};

/** Minimal selection shape — compatible with SelectionState. */
export type ConnectorSideDistributeSelection = {
  readonly connectorIds: readonly ConnectorId[];
  /**
   * When non-empty, only endpoints attached to these nodes join side groups
   * (remote ends on unselected shapes are left alone). When omitted or empty,
   * both ends of each selected connector are considered (connector-only selection).
   */
  readonly nodeIds?: readonly NodeId[];
};

/**
 * Optional document context so polygon nodes redistribute along silhouette
 * edges (circle-marker / equal-chord model) instead of the AABB.
 */
export type ConnectorSideDistributeContext = {
  readonly nodes?:
    | ReadonlyMap<NodeId, NodeRecord>
    | Readonly<Record<string, NodeRecord>>
    | readonly NodeRecord[];
  readonly getOutlineRing?: (node: NodeRecord) => readonly Point[] | undefined;
};

/** Inset used by {@link evenSideParameters} when spacing is fully even (level 0). */
export const DEFAULT_SIDE_INSET = 0;
/** Keeps usable span `1 - 2*inset ≥ 0.1` at the tight end of the spectrum. */
export const MAX_SIDE_INSET = 0.45;

/**
 * Discrete steps from even toward widest (−) and tightest (+).
 * Total levels = `2 * HALF + 1` (wide → … → even → … → tight).
 */
export const SIDE_DISTRIBUTE_HALF_STEPS = 4;
export const SIDE_DISTRIBUTE_MIN_LEVEL = -SIDE_DISTRIBUTE_HALF_STEPS;
export const SIDE_DISTRIBUTE_EVEN_LEVEL = 0;
export const SIDE_DISTRIBUTE_MAX_LEVEL = SIDE_DISTRIBUTE_HALF_STEPS;
/** First click / new selection starts as wide as possible (endpoints at corners). */
export const DEFAULT_SIDE_DISTRIBUTE_LEVEL = SIDE_DISTRIBUTE_MIN_LEVEL;
export const SIDE_DISTRIBUTE_STEP = 1;

/** @deprecated Prefer {@link SIDE_DISTRIBUTE_STEP}; kept for older callers. */
export const SIDE_INSET_STEP = SIDE_DISTRIBUTE_STEP;

const CARDINAL_SIDES: Readonly<Record<string, ParametricPortEdge>> = {
  north: "n",
  east: "e",
  south: "s",
  west: "w",
};

const QUARTER_PORTS: Readonly<Record<string, SideAndT>> = {
  "n-q1": { side: "n", t: 0.25 },
  "n-q2": { side: "n", t: 0.75 },
  "e-q1": { side: "e", t: 0.25 },
  "e-q2": { side: "e", t: 0.75 },
  "s-q1": { side: "s", t: 0.25 },
  "s-q2": { side: "s", t: 0.75 },
  "w-q1": { side: "w", t: 0.25 },
  "w-q2": { side: "w", t: 0.75 },
};

/** Corner → both adjacent sides (`t=0` = west/north end of each edge). */
const CORNER_SIDES: Readonly<Record<string, readonly [SideAndT, SideAndT]>> = {
  nw: [
    { side: "n", t: 0 },
    { side: "w", t: 0 },
  ],
  ne: [
    { side: "n", t: 1 },
    { side: "e", t: 0 },
  ],
  se: [
    { side: "s", t: 1 },
    { side: "e", t: 1 },
  ],
  sw: [
    { side: "s", t: 0 },
    { side: "w", t: 1 },
  ],
};

const SIDE_ORDER: Readonly<Record<ParametricPortEdge, number>> = {
  n: 0,
  e: 1,
  s: 2,
  w: 3,
};

const OUTLINE_CORNER_EPS = 1e-6;

type ConnectorSource =
  | ReadonlyMap<ConnectorId, ConnectorRecord>
  | Readonly<Record<string, ConnectorRecord>>
  | readonly ConnectorRecord[];

/**
 * Map a stored port id to one or more Side + `t` memberships.
 * Corners join both adjacent sides; missing / unknown → empty.
 * Outline ids (`p:o…`) are not AABB sides — use {@link buildConnectorSideGroups}
 * with an outline context instead.
 */
export function sidesAndTFromPortId(portId: string | undefined): readonly SideAndT[] {
  if (portId === undefined || portId === "") return [];
  if (isOutlineEdgePortId(portId)) return [];

  const corner = CORNER_SIDES[portId];
  if (corner !== undefined) return corner;

  if (portId.startsWith("p:")) {
    try {
      const parsed = parseParametricPortId(portId);
      return [{ side: parsed.edge, t: parsed.t }];
    } catch {
      return [];
    }
  }

  const cardinal = CARDINAL_SIDES[portId];
  if (cardinal !== undefined) {
    return [{ side: cardinal, t: 0.5 }];
  }

  const quarter = QUARTER_PORTS[portId];
  if (quarter !== undefined) {
    return [quarter];
  }

  return [];
}

/**
 * Map a stored port id to a single Side + `t`.
 * Corners return the first adjacent side; missing / unknown → `null`.
 */
export function sideAndTFromPortId(portId: string | undefined): SideAndT | null {
  return sidesAndTFromPortId(portId)[0] ?? null;
}

/** Clamp inset to `[0, MAX_SIDE_INSET]` so the usable span stays non-empty. */
export function clampSideInset(inset: number): number {
  if (!Number.isFinite(inset)) return 0;
  return Math.min(MAX_SIDE_INSET, Math.max(0, inset));
}

/** Clamp distribute level to `[MIN, MAX]` (wide → even → tight). */
export function clampSideDistributeLevel(level: number): number {
  if (!Number.isFinite(level)) return SIDE_DISTRIBUTE_EVEN_LEVEL;
  const rounded = Math.round(level);
  return Math.min(
    SIDE_DISTRIBUTE_MAX_LEVEL,
    Math.max(SIDE_DISTRIBUTE_MIN_LEVEL, rounded),
  );
}

/**
 * Even_Side_Spacing `t` values for `n` members on `[inset, 1 - inset]`.
 *
 * Places `n` attachments with **n + 1 equal gaps** from the usable start to the
 * usable end (corner→first, between connectors, last→corner). When `inset` is
 * 0 that includes the true edge corners. `n === 1` → midpoint.
 */
export function evenSideParameters(n: number, inset: number): number[] {
  const i = clampSideInset(inset);
  if (n <= 0) return [];
  const span = 1 - 2 * i;
  const gap = span / (n + 1);
  return Array.from({ length: n }, (_, k) => i + (k + 1) * gap);
}

/** Widest placement: endpoints on the corners, equal steps between (`n === 1` → mid). */
function wideSideParameters(n: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0.5];
  return Array.from({ length: n }, (_, k) => k / (n - 1));
}

function lerpSideParameters(
  from: readonly number[],
  to: readonly number[],
  u: number,
): number[] {
  const t = Math.min(1, Math.max(0, u));
  return from.map((a, i) => a + (to[i]! - a) * t);
}

/**
 * Side-distribute `t` values along the wide → even → tight spectrum.
 *
 * - `level = MIN` (−4): endpoints at corners (`0` … `1`)
 * - `level = 0`: classic even spacing (`n + 1` equal gaps including corners)
 * - `level = MAX` (+4): even spacing on the tightest usable inset span
 *
 * On outline edges, `t` is equal-chord fraction along the straight silhouette.
 */
export function sideDistributeParameters(n: number, level: number): number[] {
  if (n <= 0) return [];
  if (n === 1) return [0.5];

  const L = clampSideDistributeLevel(level);
  const even = evenSideParameters(n, DEFAULT_SIDE_INSET);
  if (L === SIDE_DISTRIBUTE_EVEN_LEVEL) return even;

  if (L < SIDE_DISTRIBUTE_EVEN_LEVEL) {
    const wide = wideSideParameters(n);
    const u =
      (L - SIDE_DISTRIBUTE_MIN_LEVEL) /
      (SIDE_DISTRIBUTE_EVEN_LEVEL - SIDE_DISTRIBUTE_MIN_LEVEL);
    return lerpSideParameters(wide, even, u);
  }

  const tight = evenSideParameters(n, MAX_SIDE_INSET);
  const u = L / SIDE_DISTRIBUTE_MAX_LEVEL;
  return lerpSideParameters(even, tight, u);
}

function lookupConnector(
  connectors: ConnectorSource,
  id: ConnectorId,
): ConnectorRecord | undefined {
  if (Array.isArray(connectors)) {
    return connectors.find((c) => c.id === id);
  }
  if (connectors instanceof Map) {
    return connectors.get(id);
  }
  return (connectors as Readonly<Record<string, ConnectorRecord>>)[id];
}

function lookupNode(
  nodes: ConnectorSideDistributeContext["nodes"],
  id: NodeId,
): NodeRecord | undefined {
  if (nodes === undefined) return undefined;
  if (Array.isArray(nodes)) {
    return nodes.find((n) => n.id === id);
  }
  if (nodes instanceof Map) {
    return nodes.get(id);
  }
  return (nodes as Readonly<Record<string, NodeRecord>>)[id];
}

function outlineRingForNode(
  nodeId: NodeId,
  context: ConnectorSideDistributeContext | undefined,
): { readonly node: NodeRecord; readonly ring: readonly Point[] } | null {
  if (context?.getOutlineRing === undefined) return null;
  const node = lookupNode(context.nodes, nodeId);
  if (node === undefined) return null;
  const ring = context.getOutlineRing(node);
  if (ring === undefined || ring.length < 2) return null;
  return { node, ring };
}

/** Outline edge memberships for a port (corners join both adjacent edges). */
function outlineMembershipsForPortId(
  portId: string | undefined,
  node: NodeRecord,
  ring: readonly Point[],
): readonly { readonly edgeIndex: number; readonly t: number }[] {
  if (portId === undefined || portId === "") return [];

  if (isOutlineEdgePortId(portId)) {
    try {
      const parsed = parseOutlineEdgePortId(portId);
      if (parsed.edgeIndex >= ring.length) return [];
      if (parsed.t <= OUTLINE_CORNER_EPS) {
        const prev = (parsed.edgeIndex + ring.length - 1) % ring.length;
        return [
          { edgeIndex: parsed.edgeIndex, t: 0 },
          { edgeIndex: prev, t: 1 },
        ];
      }
      if (parsed.t >= 1 - OUTLINE_CORNER_EPS) {
        const next = (parsed.edgeIndex + 1) % ring.length;
        return [
          { edgeIndex: parsed.edgeIndex, t: 1 },
          { edgeIndex: next, t: 0 },
        ];
      }
      return [parsed];
    } catch {
      return [];
    }
  }

  let marker: Point;
  try {
    marker = resolvePortDefinition(node, portId).local;
  } catch {
    const aabb = sidesAndTFromPortId(portId)[0];
    if (aabb === undefined) return [];
    marker = markerLocalFromEdgeT(node.bounds, aabb.side, aabb.t);
  }

  const center = {
    x: node.bounds.width / 2,
    y: node.bounds.height / 2,
  };
  const attachment = projectMarkerToOutline(marker, center, ring);
  const loc = closestOutlineEdgeLocation(attachment, ring);
  if (loc === null) return [];

  if (loc.t <= OUTLINE_CORNER_EPS) {
    const prev = (loc.edgeIndex + ring.length - 1) % ring.length;
    return [
      { edgeIndex: loc.edgeIndex, t: 0 },
      { edgeIndex: prev, t: 1 },
    ];
  }
  if (loc.t >= 1 - OUTLINE_CORNER_EPS) {
    const next = (loc.edgeIndex + 1) % ring.length;
    return [
      { edgeIndex: loc.edgeIndex, t: 1 },
      { edgeIndex: next, t: 0 },
    ];
  }
  return [loc];
}

function membersForEndpoint(
  connectorId: ConnectorId,
  role: ConnectorEndpointRole,
  endpoint: EndpointRef,
  context: ConnectorSideDistributeContext | undefined,
): ConnectorSideGroupMember[] {
  if (endpoint.kind !== "port") return [];

  const outline = outlineRingForNode(endpoint.nodeId, context);
  if (outline !== null) {
    return outlineMembershipsForPortId(endpoint.portId, outline.node, outline.ring).map(
      (mapped) => ({
        connectorId,
        role,
        nodeId: endpoint.nodeId,
        side: "n" as const,
        outlineEdgeIndex: mapped.edgeIndex,
        currentT: mapped.t,
      }),
    );
  }

  return sidesAndTFromPortId(endpoint.portId).map((mapped) => ({
    connectorId,
    role,
    nodeId: endpoint.nodeId,
    side: mapped.side,
    currentT: mapped.t,
  }));
}

function groupKey(
  nodeId: NodeId,
  side: ParametricPortEdge,
  outlineEdgeIndex: number | undefined,
): string {
  if (outlineEdgeIndex !== undefined) {
    return `${nodeId}\0o${outlineEdgeIndex}`;
  }
  return `${nodeId}\0${side}`;
}

function endpointPatchKey(connectorId: ConnectorId, role: ConnectorEndpointRole): string {
  return `${connectorId}\0${role}`;
}

/**
 * Inspect both ends of selected connectors; bucket by `(nodeId, side)` or
 * `(nodeId, outlineEdgeIndex)` when outline context is provided for the node.
 */
export function buildConnectorSideGroups(
  selection: ConnectorSideDistributeSelection,
  connectors: ConnectorSource,
  context?: ConnectorSideDistributeContext,
): ConnectorSideGroup[] {
  const buckets = new Map<string, ConnectorSideGroupMember[]>();
  const order: string[] = [];
  const selectedNodes =
    selection.nodeIds !== undefined && selection.nodeIds.length > 0
      ? new Set(selection.nodeIds)
      : null;

  for (const connectorId of selection.connectorIds) {
    const connector = lookupConnector(connectors, connectorId);
    if (connector === undefined) continue;

    for (const role of ["source", "target"] as const) {
      const endpoint = role === "source" ? connector.source : connector.target;
      for (const member of membersForEndpoint(connectorId, role, endpoint, context)) {
        if (selectedNodes !== null && !selectedNodes.has(member.nodeId)) {
          continue;
        }
        const key = groupKey(member.nodeId, member.side, member.outlineEdgeIndex);
        let list = buckets.get(key);
        if (list === undefined) {
          list = [];
          buckets.set(key, list);
          order.push(key);
        }
        list.push(member);
      }
    }
  }

  return order.map((key) => {
    const members = buckets.get(key)!;
    const first = members[0]!;
    return {
      nodeId: first.nodeId,
      side: first.side,
      ...(first.outlineEdgeIndex !== undefined
        ? { outlineEdgeIndex: first.outlineEdgeIndex }
        : {}),
      members,
    };
  });
}

export function hasConnectorSideGroup(
  selection: ConnectorSideDistributeSelection,
  connectors: ConnectorSource,
  context?: ConnectorSideDistributeContext,
): boolean {
  return buildConnectorSideGroups(selection, connectors, context).length > 0;
}

function compareMembers(a: ConnectorSideGroupMember, b: ConnectorSideGroupMember): number {
  if (a.currentT !== b.currentT) return a.currentT - b.currentT;
  if (a.connectorId !== b.connectorId) {
    return a.connectorId < b.connectorId ? -1 : 1;
  }
  if (a.role === b.role) return 0;
  return a.role < b.role ? -1 : 1;
}

function isNamedCornerPortId(portId: string | undefined): boolean {
  return portId !== undefined && CORNER_SIDES[portId] !== undefined;
}

/** Outline edge endpoints stay put (same role as named AABB corners). */
function isOutlineVertexPortId(portId: string | undefined): boolean {
  if (portId === undefined || !isOutlineEdgePortId(portId)) return false;
  try {
    const { t } = parseOutlineEdgePortId(portId);
    return t <= OUTLINE_CORNER_EPS || t >= 1 - OUTLINE_CORNER_EPS;
  } catch {
    return false;
  }
}

type PendingPatch = {
  readonly entry: ConnectorEndpointPatchEntry;
  readonly groupSize: number;
  readonly side: ParametricPortEdge;
  readonly outlineEdgeIndex?: number;
};

/** Prefer larger group; tie-break AABB side order, then outline edge index. */
function prefersPending(candidate: PendingPatch, existing: PendingPatch): boolean {
  if (candidate.groupSize !== existing.groupSize) {
    return candidate.groupSize > existing.groupSize;
  }
  const cOutline = candidate.outlineEdgeIndex;
  const eOutline = existing.outlineEdgeIndex;
  if (cOutline !== undefined || eOutline !== undefined) {
    if (cOutline === undefined) return false;
    if (eOutline === undefined) return true;
    return cOutline < eOutline;
  }
  return SIDE_ORDER[candidate.side] < SIDE_ORDER[existing.side];
}

function encodeDistributedPortId(group: ConnectorSideGroup, t: number): string {
  if (group.outlineEdgeIndex !== undefined) {
    return encodeOutlineEdgePortId(group.outlineEdgeIndex, t);
  }
  return encodeParametricPortId(group.side, t);
}

/**
 * Sort each group by current `t`; assign new parametric ports to non-corner
 * endpoints. Outline groups write `p:o{i}:{t}` (equal-chord along the edge).
 */
export function computeConnectorSideDistributePatches(
  selection: ConnectorSideDistributeSelection,
  connectors: ConnectorSource,
  level: number = DEFAULT_SIDE_DISTRIBUTE_LEVEL,
  context?: ConnectorSideDistributeContext,
): ConnectorEndpointPatchEntry[] {
  const groups = buildConnectorSideGroups(selection, connectors, context);
  const pending = new Map<string, PendingPatch>();

  for (const group of groups) {
    const sorted = [...group.members].sort(compareMembers);
    const movable: ConnectorSideGroupMember[] = [];

    for (const member of sorted) {
      const connector = lookupConnector(connectors, member.connectorId);
      if (connector === undefined) continue;
      const previous = member.role === "source" ? connector.source : connector.target;
      if (!isPortEndpoint(previous)) continue;
      if (isNamedCornerPortId(previous.portId) || isOutlineVertexPortId(previous.portId)) {
        continue;
      }
      movable.push(member);
    }

    if (movable.length === 0) continue;

    const ts = sideDistributeParameters(movable.length, level);

    for (let i = 0; i < movable.length; i++) {
      const member = movable[i]!;
      const t = ts[i]!;
      const portId = encodeDistributedPortId(group, t);
      const connector = lookupConnector(connectors, member.connectorId);
      if (connector === undefined) continue;
      const previous = member.role === "source" ? connector.source : connector.target;
      if (!isPortEndpoint(previous) || previous.portId === portId) continue;

      const entry: ConnectorEndpointPatchEntry = {
        connectorId: member.connectorId,
        role: member.role,
        newEndpoint: { kind: "port" as const, nodeId: member.nodeId, portId },
      };
      const candidate: PendingPatch = {
        entry,
        groupSize: movable.length,
        side: group.side,
        ...(group.outlineEdgeIndex !== undefined
          ? { outlineEdgeIndex: group.outlineEdgeIndex }
          : {}),
      };
      const key = endpointPatchKey(member.connectorId, member.role);
      const existing = pending.get(key);
      if (existing === undefined || prefersPending(candidate, existing)) {
        pending.set(key, candidate);
      }
    }
  }

  return [...pending.values()].map((p) => p.entry);
}
