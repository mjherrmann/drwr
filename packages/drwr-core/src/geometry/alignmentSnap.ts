/**
 * Alignment snap: per-axis nearest-wins among AABB grid snap and
 * peer center-to-center candidates, plus ephemeral snap-guide emission.
 *
 * Move uses origin (+ on-grid peer center) translation deltas.
 * Resize uses free-edge deltas so the moving handle locks to every minor grid.
 * In-threshold center align beats a closer origin/edge grid snap so peer
 * centers stay reachable; mid-cell origin grid still applies when no center
 * is in range.
 */

import type { INodeIndex } from "../index/NodeIndex";
import type { ISpatialIndex } from "../index/SpatialIndex";
import { computeTransformOverlayRect } from "../render/transformOverlay";
import type { NodeId, NodeRecord, Point, Rect } from "../types";
import { boundingBoxOfPoints } from "./rect";
import { snapScalar } from "./grid";

export type SnapGuideKind = "grid" | "center" | "edge";
export type SnapGuideAxis = "x" | "y";

/** Which AABB edge is free to move during anchored resize (`none` = axis locked). */
export type ResizeFreeEdge = "min" | "max" | "none";

export interface ResizeFreeEdges {
  readonly x: ResizeFreeEdge;
  readonly y: ResizeFreeEdge;
}

/** Ephemeral H/V world line for one frame. */
export interface SnapGuide {
  readonly kind: SnapGuideKind;
  readonly axis: SnapGuideAxis;
  /** World X for vertical guides; world Y for horizontal guides. */
  readonly position: number;
}

export interface AlignmentSnapInput {
  readonly subjectAabb: Rect;
  /** Peer AABB centers compete on each axis. */
  readonly peerAabbs: readonly Rect[];
  readonly gridUnit: number;
  /** World-space eligibility radius for center candidates (already converted from screen px). */
  readonly thresholdWorld: number;
  /**
   * When set, grid/center deltas move free edges only (resize via cursor nudge).
   * Omit for translate move / placement.
   */
  readonly resizeFreeEdges?: ResizeFreeEdges;
}

export interface AlignmentSnapResult {
  readonly dx: number;
  readonly dy: number;
  readonly guides: readonly SnapGuide[];
}

/** Filter snap guides to only peer-to-peer kinds (center/edge), excluding grid. */
export function peerOnlyGuides(guides: readonly SnapGuide[]): readonly SnapGuide[] {
  return guides.filter((g) => g.kind !== "grid");
}

interface AxisCandidate {
  readonly kind: SnapGuideKind;
  /** Delta applied to the pose (translation or free-edge / cursor nudge). */
  readonly delta: number;
  /**
   * When set, used only for center threshold eligibility (true center distance).
   * Nearest-wins still compares `|delta|`.
   */
  readonly eligibilityAbs?: number;
  /** World guide position when kind is center (peer center). */
  readonly guidePosition?: number;
  /**
   * AABB origin/edge grid snap (always eligible for mid-cell feel). Yields to an
   * in-threshold center candidate so peer center align stays reachable.
   */
  readonly originGrid?: boolean;
}

const TIE_EPS = 1e-9;

function isOnGrid(value: number, gridUnit: number): boolean {
  if (gridUnit <= 0) return false;
  return Math.abs(value / gridUnit - Math.round(value / gridUnit)) < TIE_EPS;
}

function rectCenterOnAxis(rect: Rect, axis: SnapGuideAxis): number {
  return axis === "x" ? rect.x + rect.width / 2 : rect.y + rect.height / 2;
}

function originOnAxis(rect: Rect, axis: SnapGuideAxis): number {
  return axis === "x" ? rect.x : rect.y;
}

function farOnAxis(rect: Rect, axis: SnapGuideAxis): number {
  return axis === "x" ? rect.x + rect.width : rect.y + rect.height;
}

/**
 * Derive which AABB edges move from a resize handle vs its opposite anchor
 * (local-space handle/anchor from the resize snapshot).
 */
export function resizeFreeEdgesFromHandleAnchor(
  handleLocal: Point,
  anchorLocal: Point,
): ResizeFreeEdges {
  const hx = handleLocal.x - anchorLocal.x;
  const hy = handleLocal.y - anchorLocal.y;
  return {
    x: hx > TIE_EPS ? "max" : hx < -TIE_EPS ? "min" : "none",
    y: hy > TIE_EPS ? "max" : hy < -TIE_EPS ? "min" : "none",
  };
}

/**
 * Prefer smaller |delta|; on tie within TIE_EPS, prefer grid.
 * Grid candidates are always eligible. Center candidates use thresholdWorld.
 *
 * In-threshold center beats a closer origin/edge grid snap so center-to-center
 * align remains reachable while mid-cell origin grid snap is preserved when no
 * peer center is in range. Exact |delta| ties still prefer grid (Req 4.5).
 */
function pickNearestCandidate(candidates: readonly AxisCandidate[]): AxisCandidate | null {
  let best: AxisCandidate | null = null;
  for (const candidate of candidates) {
    const abs = Math.abs(candidate.delta);
    if (best === null) {
      best = candidate;
      continue;
    }
    const bestAbs = Math.abs(best.delta);
    if (abs < bestAbs - TIE_EPS) {
      best = candidate;
      continue;
    }
    // On tie, prefer non-grid (center/edge) so peer-to-peer alignment shows
    // a visible guide even when the peer happens to be on-grid.
    if (Math.abs(abs - bestAbs) <= TIE_EPS && candidate.kind !== "grid" && best.kind === "grid") {
      best = candidate;
    }
  }
  return best;
}

function isCenterEligible(candidate: AxisCandidate, thresholdWorld: number): boolean {
  if (candidate.kind === "grid") return false;
  const eligibility = candidate.eligibilityAbs ?? Math.abs(candidate.delta);
  return thresholdWorld > 0 && eligibility <= thresholdWorld;
}

function pickAxisWinner(
  candidates: readonly AxisCandidate[],
  thresholdWorld: number,
): AxisCandidate | null {
  const originGrids: AxisCandidate[] = [];
  const otherGrids: AxisCandidate[] = [];
  const eligibleNonGrid: AxisCandidate[] = [];

  for (const candidate of candidates) {
    if (candidate.kind === "grid") {
      if (candidate.originGrid === true) {
        originGrids.push(candidate);
      } else {
        otherGrids.push(candidate);
      }
      continue;
    }
    if (isCenterEligible(candidate, thresholdWorld)) {
      eligibleNonGrid.push(candidate);
    }
  }

  if (eligibleNonGrid.length > 0) {
    const bestNonGrid = pickNearestCandidate(eligibleNonGrid);
    if (bestNonGrid === null) return null;
    const bestOrigin = pickNearestCandidate(originGrids);
    if (bestOrigin !== null) {
      const nonGridAbs = Math.abs(bestNonGrid.delta);
      const originAbs = Math.abs(bestOrigin.delta);
      // Exact tie with origin grid → grid (Requirement 4.5).
      if (Math.abs(nonGridAbs - originAbs) <= TIE_EPS) {
        return bestOrigin;
      }
    }
    // Non-grid within threshold wins over a closer origin grid; still competes
    // with on-grid peer-center grid candidates via nearest-wins.
    return pickNearestCandidate([...eligibleNonGrid, ...otherGrids]);
  }

  return pickNearestCandidate([...originGrids, ...otherGrids]);
}

/**
 * With one edge anchored, moving the free edge by `2 * centerDelta` moves the
 * AABB center by `centerDelta`.
 */
function freeEdgeDeltaForCenter(centerDelta: number, free: ResizeFreeEdge): number | null {
  if (free === "none") return null;
  return 2 * centerDelta;
}

function collectAxisCandidates(
  axis: SnapGuideAxis,
  subject: Rect,
  peers: readonly Rect[],
  gridUnit: number,
  freeEdge: ResizeFreeEdge | undefined,
): AxisCandidate[] {
  const candidates: AxisCandidate[] = [];
  const subjectCenter = rectCenterOnAxis(subject, axis);
  const resizing = freeEdge !== undefined;

  if (resizing && freeEdge === "none") {
    return candidates;
  }

  if (gridUnit > 0) {
    if (!resizing) {
      const origin = originOnAxis(subject, axis);
      candidates.push({
        kind: "grid",
        delta: snapScalar(origin, gridUnit) - origin,
        originGrid: true,
      });
    } else if (freeEdge === "min") {
      const edge = originOnAxis(subject, axis);
      candidates.push({
        kind: "grid",
        delta: snapScalar(edge, gridUnit) - edge,
        originGrid: true,
      });
    } else if (freeEdge === "max") {
      const edge = farOnAxis(subject, axis);
      candidates.push({
        kind: "grid",
        delta: snapScalar(edge, gridUnit) - edge,
        originGrid: true,
      });
    }
  }

  // Subject reference points for edge/center alignment.
  const subjectMin = originOnAxis(subject, axis);
  const subjectMax = farOnAxis(subject, axis);

  let nearestCenter: AxisCandidate | null = null;
  let nearestEdge: AxisCandidate | null = null;

  for (const peer of peers) {
    const peerCenter = rectCenterOnAxis(peer, axis);
    const peerMin = originOnAxis(peer, axis);
    const peerMax = farOnAxis(peer, axis);
    const centerDelta = peerCenter - subjectCenter;

    if (gridUnit > 0 && isOnGrid(peerCenter, gridUnit)) {
      if (!resizing) {
        candidates.push({ kind: "grid", delta: centerDelta });
        // Also track as center so peer-to-peer snap is visible even on grid.
        if (nearestCenter === null || Math.abs(centerDelta) < Math.abs(nearestCenter.delta)) {
          nearestCenter = { kind: "center", delta: centerDelta, guidePosition: peerCenter };
        }
      } else {
        const edgeDelta = freeEdgeDeltaForCenter(centerDelta, freeEdge!);
        if (edgeDelta !== null) {
          candidates.push({ kind: "grid", delta: edgeDelta });
          if (nearestCenter === null || Math.abs(edgeDelta) < Math.abs(nearestCenter.delta)) {
            nearestCenter = {
              kind: "center",
              delta: edgeDelta,
              eligibilityAbs: Math.abs(centerDelta),
              guidePosition: peerCenter,
            };
          }
        }
      }
      // Still fall through to edge candidates — peer edges may not be on grid.
    } else {
      // Off-grid peer center → center candidate (existing behavior).
      if (!resizing) {
        if (nearestCenter === null || Math.abs(centerDelta) < Math.abs(nearestCenter.delta)) {
          nearestCenter = { kind: "center", delta: centerDelta, guidePosition: peerCenter };
        }
      } else {
        const edgeDelta = freeEdgeDeltaForCenter(centerDelta, freeEdge!);
        if (edgeDelta !== null) {
          if (nearestCenter === null || Math.abs(edgeDelta) < Math.abs(nearestCenter.delta)) {
            nearestCenter = {
              kind: "center",
              delta: edgeDelta,
              eligibilityAbs: Math.abs(centerDelta),
              guidePosition: peerCenter,
            };
          }
        }
      }
    }

    // --- Edge-to-edge and edge-to-center candidates ---
    // Peer edges as targets for subject edges and center; subject center as
    // target for peer edges. These use the same threshold gating as center.
    if (!resizing) {
      // Subject edges → peer edges
      updateNearestEdge(peerMin - subjectMin, peerMin);
      updateNearestEdge(peerMin - subjectMax, peerMin);
      updateNearestEdge(peerMax - subjectMin, peerMax);
      updateNearestEdge(peerMax - subjectMax, peerMax);
      // Subject center → peer edges
      updateNearestEdge(peerMin - subjectCenter, peerMin);
      updateNearestEdge(peerMax - subjectCenter, peerMax);
      // Subject edges → peer center
      updateNearestEdge(peerCenter - subjectMin, peerCenter);
      updateNearestEdge(peerCenter - subjectMax, peerCenter);
    } else {
      // During resize only the free edge moves.
      if (freeEdge === "min") {
        updateNearestEdge(peerMin - subjectMin, peerMin);
        updateNearestEdge(peerMax - subjectMin, peerMax);
        updateNearestEdge(peerCenter - subjectMin, peerCenter);
      } else if (freeEdge === "max") {
        updateNearestEdge(peerMin - subjectMax, peerMin);
        updateNearestEdge(peerMax - subjectMax, peerMax);
        updateNearestEdge(peerCenter - subjectMax, peerCenter);
      }
    }
  }

  if (nearestCenter !== null) {
    candidates.push(nearestCenter);
  }
  if (nearestEdge !== null) {
    candidates.push(nearestEdge);
  }
  return candidates;

  function updateNearestEdge(delta: number, guidePosition: number): void {
    if (nearestEdge === null || Math.abs(delta) < Math.abs(nearestEdge.delta)) {
      nearestEdge = { kind: "edge", delta, guidePosition };
    }
  }
}

function applyResizeAxisDelta(
  aabb: Rect,
  axis: SnapGuideAxis,
  delta: number,
  free: ResizeFreeEdge,
): Rect {
  if (free === "none" || delta === 0) return aabb;
  if (axis === "x") {
    if (free === "max") {
      return { ...aabb, width: aabb.width + delta };
    }
    return { ...aabb, x: aabb.x + delta, width: aabb.width - delta };
  }
  if (free === "max") {
    return { ...aabb, height: aabb.height + delta };
  }
  return { ...aabb, y: aabb.y + delta, height: aabb.height - delta };
}

function pushGridGuides(
  axis: SnapGuideAxis,
  snappedAabb: Rect,
  gridUnit: number,
  guides: SnapGuide[],
): void {
  const edgeA = originOnAxis(snappedAabb, axis);
  const edgeB = farOnAxis(snappedAabb, axis);
  const mid = (edgeA + edgeB) / 2;
  let emitted = false;
  if (isOnGrid(edgeA, gridUnit)) {
    guides.push({ kind: "grid", axis, position: edgeA });
    emitted = true;
  }
  if (isOnGrid(edgeB, gridUnit)) {
    guides.push({ kind: "grid", axis, position: edgeB });
    emitted = true;
  }
  if (!emitted && isOnGrid(mid, gridUnit)) {
    guides.push({ kind: "grid", axis, position: mid });
    emitted = true;
  }
  if (!emitted) {
    guides.push({ kind: "grid", axis, position: edgeA });
  }
}

function emitGuidesForAxis(
  winner: AxisCandidate | null,
  axis: SnapGuideAxis,
  subjectAabb: Rect,
  snappedAabb: Rect,
  gridUnit: number,
  guides: SnapGuide[],
): void {
  if (winner === null) return;
  if (winner.kind === "grid") {
    pushGridGuides(axis, snappedAabb, gridUnit, guides);
    return;
  }
  guides.push({
    kind: winner.kind,
    axis,
    position: winner.guidePosition ?? rectCenterOnAxis(subjectAabb, axis) + winner.delta,
  });
}

/**
 * After snapping, check every subject reference line (4 edges + 2 centers)
 * against every peer reference line. Emit a guide for each exact match.
 * This produces green lines wherever two shapes' perimeters or centers align.
 */
function emitAllPeerAlignmentGuides(
  snappedAabb: Rect,
  peerAabbs: readonly Rect[],
  guides: SnapGuide[],
): void {
  if (peerAabbs.length === 0) return;

  const emitted = new Set<string>();
  // Avoid duplicates from the single-winner emission above.
  for (const g of guides) {
    if (g.kind !== "grid") emitted.add(`${g.axis}:${g.position}`);
  }

  for (const axis of ["x", "y"] as const) {
    const subjectLines = [
      originOnAxis(snappedAabb, axis),
      farOnAxis(snappedAabb, axis),
      rectCenterOnAxis(snappedAabb, axis),
    ];

    for (const peer of peerAabbs) {
      const peerLines = [
        originOnAxis(peer, axis),
        farOnAxis(peer, axis),
        rectCenterOnAxis(peer, axis),
      ];

      for (const sl of subjectLines) {
        for (const pl of peerLines) {
          if (Math.abs(sl - pl) < TIE_EPS) {
            const key = `${axis}:${sl}`;
            if (!emitted.has(key)) {
              emitted.add(key);
              guides.push({ kind: "edge", axis, position: sl });
            }
          }
        }
      }
    }
  }
}

/**
 * Per-axis Nearest_Wins among grid snap and peer-center alignments.
 * Returns deltas to apply (translation for move; free-edge / cursor nudge for resize).
 */
export function computeAlignmentSnap(input: AlignmentSnapInput): AlignmentSnapResult {
  const { subjectAabb, peerAabbs, gridUnit, thresholdWorld, resizeFreeEdges } = input;
  const freeX = resizeFreeEdges?.x;
  const freeY = resizeFreeEdges?.y;

  const xWinner = pickAxisWinner(
    collectAxisCandidates("x", subjectAabb, peerAabbs, gridUnit, freeX),
    thresholdWorld,
  );
  const yWinner = pickAxisWinner(
    collectAxisCandidates("y", subjectAabb, peerAabbs, gridUnit, freeY),
    thresholdWorld,
  );

  const dx = xWinner?.delta ?? 0;
  const dy = yWinner?.delta ?? 0;

  let snappedAabb: Rect;
  if (resizeFreeEdges !== undefined) {
    snappedAabb = applyResizeAxisDelta(subjectAabb, "x", dx, resizeFreeEdges.x);
    snappedAabb = applyResizeAxisDelta(snappedAabb, "y", dy, resizeFreeEdges.y);
  } else {
    snappedAabb = {
      x: subjectAabb.x + dx,
      y: subjectAabb.y + dy,
      width: subjectAabb.width,
      height: subjectAabb.height,
    };
  }

  const guides: SnapGuide[] = [];
  emitGuidesForAxis(xWinner, "x", subjectAabb, snappedAabb, gridUnit, guides);
  emitGuidesForAxis(yWinner, "y", subjectAabb, snappedAabb, gridUnit, guides);

  // Emit peer-alignment guides for every subject edge/center that coincides
  // with any peer edge/center after snap. This ensures green lines show for
  // all perimeter alignments regardless of whether grid or peer won the axis.
  emitAllPeerAlignmentGuides(snappedAabb, peerAabbs, guides);

  return { dx, dy, guides };
}

/** Union of transform-overlay AABBs for one or more nodes. */
export function unionTransformOverlayAabb(nodes: readonly NodeRecord[]): Rect {
  if (nodes.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  const points: { x: number; y: number }[] = [];
  for (const node of nodes) {
    const rect = computeTransformOverlayRect(node);
    points.push(
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
      { x: rect.x, y: rect.y + rect.height },
    );
  }
  return boundingBoxOfPoints(points);
}

/** Peers = document nodes except excludeIds; subject AABB supplied by caller. */
export function computeNodeAlignmentSnap(args: {
  subjectAabb: Rect;
  documentNodes: readonly NodeRecord[];
  excludeNodeIds: ReadonlySet<NodeId>;
  gridUnit: number;
  thresholdWorld: number;
  resizeFreeEdges?: ResizeFreeEdges;
  /** When provided, uses R-tree range query instead of full-node scan. */
  spatialIndex?: ISpatialIndex;
  /** O(1) node lookup by id — avoids linear scan when spatialIndex is used. */
  nodeIndex?: INodeIndex;
  /**
   * Visible viewport bounds (world-space). When provided with a spatial index,
   * the search rect expands to the viewport so that shapes with collinear edges
   * (far apart on the perpendicular axis) are still found as alignment peers.
   * Without this, only shapes within `thresholdWorld` of the subject are queried.
   */
  viewportBounds?: Rect;
}): AlignmentSnapResult {
  const peerAabbs: Rect[] = [];

  if (args.spatialIndex !== undefined) {
    // Use viewport bounds when available so collinear edges far on the
    // perpendicular axis are still found. Fall back to subject ± threshold.
    let searchRect: Rect;
    if (args.viewportBounds !== undefined) {
      searchRect = args.viewportBounds;
    } else {
      const t = args.thresholdWorld;
      searchRect = {
        x: args.subjectAabb.x - t,
        y: args.subjectAabb.y - t,
        width: args.subjectAabb.width + 2 * t,
        height: args.subjectAabb.height + 2 * t,
      };
    }
    const entries = args.spatialIndex.queryRange(searchRect);
    for (const entry of entries) {
      if (entry.kind !== "node") continue;
      if (args.excludeNodeIds.has(entry.id as NodeId)) continue;
      const node = args.nodeIndex?.get(entry.id as NodeId)
        ?? args.documentNodes.find((n) => n.id === entry.id);
      if (node === undefined) continue;
      peerAabbs.push(computeTransformOverlayRect(node));
    }
  } else {
    // Fallback: linear scan (backward-compatible path).
    for (const node of args.documentNodes) {
      if (args.excludeNodeIds.has(node.id)) continue;
      peerAabbs.push(computeTransformOverlayRect(node));
    }
  }

  return computeAlignmentSnap({
    subjectAabb: args.subjectAabb,
    peerAabbs,
    gridUnit: args.gridUnit,
    thresholdWorld: args.thresholdWorld,
    ...(args.resizeFreeEdges !== undefined ? { resizeFreeEdges: args.resizeFreeEdges } : {}),
  });
}
