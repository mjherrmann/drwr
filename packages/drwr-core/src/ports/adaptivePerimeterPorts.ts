/**
 * Adaptive_Perimeter_Ports — Port_Offer_Set via equal-chord outline samples.
 *
 * Default AABB ring: named corners + cardinals; markers on the AABB via
 * center→sample rays. Polygon outline rings use the circumcircle as the marker
 * manifold: shape-corner rays split the circle; equal-chord samples along each
 * straight outline edge map to circle markers (`p:o{i}:{t}`). Polygon offers
 * seed geometric edge midpoints (idle start arrows) — not N/E/S/W cardinals,
 * which miss midpoints on non-rectilinear silhouettes. Curve silhouettes use
 * `ringIsSampleSet` (cardinals only; AABB-exit markers). Outline projection
 * remains the attachment path.
 */

import type { PortDefinition } from "../plugins/types";
import type { NodeRecord, Point } from "../types";
import { MAJOR_GRID_INTERVAL, PORT_OFFER_SPACING_GRID_UNITS } from "../config";
import { markerOnCircumcircle } from "./markerCircle";
import {
  encodeOutlineEdgePortId,
  encodeParametricPortId,
  type ParametricPortEdge,
} from "./parametricPortId";
import { markerLocalFromEdgeT } from "./resolvePortDefinition";

/** Local-space coincidence epsilon scale: `eps = PORT_COINCIDENCE_EPSILON * max(L, 1)`. */
export const PORT_COINCIDENCE_EPSILON = 1e-6;

const EPS = 1e-9;

/** World-space chord spacing for offer samples from Effective_Grid_Unit. */
export function portOfferSpacing(effectiveGridUnit: number): number {
  if (!(effectiveGridUnit > 0)) return effectiveGridUnit;
  return effectiveGridUnit * PORT_OFFER_SPACING_GRID_UNITS;
}

export interface AdaptivePortsOptions {
  /**
   * Closed outline ring in local space (vertices only). Edge i connects
   * `ring[i]` → `ring[(i+1) % n]`. Defaults to the AABB corner ring
   * `nw → ne → se → sw`.
   */
  readonly outlineRing?: readonly Point[];
  /**
   * When true, `outlineRing` vertices are the complete outline sample set:
   * emit a port for each vertex only (no half-edge fill, no forced mids).
   * Use for equal-chord curve samples (circle / cylinder arcs).
   */
  readonly ringIsSampleSet?: boolean;
}

interface AabbHit {
  readonly edge: ParametricPortEdge;
  readonly t: number;
  readonly point: Point;
}

function coincidenceEpsilon(scale: number): number {
  return PORT_COINCIDENCE_EPSILON * Math.max(scale, 1);
}

function positionKey(local: Point): string {
  return `${local.x.toFixed(9)},${local.y.toFixed(9)}`;
}

function tryAdd(
  out: PortDefinition[],
  seenIds: Set<string>,
  seenPositions: Set<string>,
  port: PortDefinition,
): void {
  if (seenIds.has(port.id)) return;
  const key = positionKey(port.local);
  if (seenPositions.has(key)) return;
  seenIds.add(port.id);
  seenPositions.add(key);
  out.push(port);
}

function nearNamedT(t: number, edgeLength: number): boolean {
  const epsT = coincidenceEpsilon(edgeLength) / Math.max(edgeLength, 1);
  return Math.abs(t - 0) <= epsT || Math.abs(t - 0.5) <= epsT || Math.abs(t - 1) <= epsT;
}

function nearMidT(t: number, edgeLength: number): boolean {
  const epsT = coincidenceEpsilon(edgeLength) / Math.max(edgeLength, 1);
  return Math.abs(t - 0.5) <= epsT;
}

/** Named AABB corner for an edge exit at t≈0 or t≈1 (`t=0` = west/north end). */
function namedCornerForEdgeEnd(edge: ParametricPortEdge, atStart: boolean): string {
  switch (edge) {
    case "n":
      return atStart ? "nw" : "ne";
    case "e":
      return atStart ? "ne" : "se";
    case "s":
      return atStart ? "sw" : "se";
    case "w":
      return atStart ? "nw" : "sw";
  }
}

function aabbRing(w: number, h: number): readonly Point[] {
  return [
    { x: 0, y: 0 },
    { x: w, y: 0 },
    { x: w, y: h },
    { x: 0, y: h },
  ];
}

function namedAabbPorts(w: number, h: number): readonly PortDefinition[] {
  return [
    { id: "nw", local: { x: 0, y: 0 } },
    { id: "north", local: { x: w / 2, y: 0 } },
    { id: "ne", local: { x: w, y: 0 } },
    { id: "east", local: { x: w, y: h / 2 } },
    { id: "se", local: { x: w, y: h } },
    { id: "south", local: { x: w / 2, y: h } },
    { id: "sw", local: { x: 0, y: h } },
    { id: "west", local: { x: 0, y: h / 2 } },
  ];
}

function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/**
 * Map world port-offer spacing onto a local outline segment after node scale.
 * Resize grows shapes via scaleX/scaleY while Base_Bounds stay fixed — sampling
 * must use local chord so world spacing stays ≈ {@link portOfferSpacing}.
 */
export function localChordTargetForSegment(
  start: Point,
  end: Point,
  scaleX: number,
  scaleY: number,
  worldUnit: number,
): { readonly localLen: number; readonly worldLen: number; readonly localUnit: number } {
  const lx = end.x - start.x;
  const ly = end.y - start.y;
  const localLen = Math.hypot(lx, ly);
  const sx = Math.abs(scaleX) || 1;
  const sy = Math.abs(scaleY) || 1;
  const worldLen = Math.hypot(lx * sx, ly * sy);
  if (!(worldUnit > 0) || localLen < EPS || worldLen < EPS) {
    return { localLen, worldLen, localUnit: worldUnit };
  }
  return { localLen, worldLen, localUnit: (worldUnit * localLen) / worldLen };
}

/**
 * Local chord target for closed curve rings (circle / ellipse) under node scale.
 * Uses geometric mean of |scaleX| and |scaleY| so world arc spacing ≈ spacing.
 */
export function localChordTargetForUniformScale(
  scaleX: number,
  scaleY: number,
  worldUnit: number,
): number {
  if (!(worldUnit > 0)) return worldUnit;
  const sx = Math.abs(scaleX) || 1;
  const sy = Math.abs(scaleY) || 1;
  return worldUnit / Math.sqrt(sx * sy);
}

/**
 * First positive intersection of ray `origin + t * dir` (t > 0) with the AABB
 * boundary `0..w × 0..h`. Returns edge letter and edge parameter t ∈ [0,1].
 */
function rayAabbExit(
  origin: Point,
  dir: Point,
  w: number,
  h: number,
): AabbHit | null {
  const len = Math.hypot(dir.x, dir.y);
  if (len < EPS) return null;
  const dx = dir.x / len;
  const dy = dir.y / len;
  const candidates: AabbHit[] = [];

  const pushHit = (edge: ParametricPortEdge, tRay: number, point: Point, edgeT: number): void => {
    if (tRay <= EPS) return;
    const clamped = Math.min(1, Math.max(0, edgeT));
    candidates.push({ edge, t: clamped, point });
  };

  if (Math.abs(dx) > EPS) {
    if (dx > 0) {
      const tRay = (w - origin.x) / dx;
      const y = origin.y + tRay * dy;
      if (y >= -EPS && y <= h + EPS) {
        pushHit("e", tRay, { x: w, y: Math.min(h, Math.max(0, y)) }, y / Math.max(h, EPS));
      }
    } else {
      const tRay = (0 - origin.x) / dx;
      const y = origin.y + tRay * dy;
      if (y >= -EPS && y <= h + EPS) {
        pushHit("w", tRay, { x: 0, y: Math.min(h, Math.max(0, y)) }, y / Math.max(h, EPS));
      }
    }
  }

  if (Math.abs(dy) > EPS) {
    if (dy > 0) {
      const tRay = (h - origin.y) / dy;
      const x = origin.x + tRay * dx;
      if (x >= -EPS && x <= w + EPS) {
        pushHit("s", tRay, { x: Math.min(w, Math.max(0, x)), y: h }, x / Math.max(w, EPS));
      }
    } else {
      const tRay = (0 - origin.y) / dy;
      const x = origin.x + tRay * dx;
      if (x >= -EPS && x <= w + EPS) {
        pushHit("n", tRay, { x: Math.min(w, Math.max(0, x)), y: 0 }, x / Math.max(w, EPS));
      }
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const ta = Math.hypot(a.point.x - origin.x, a.point.y - origin.y);
    const tb = Math.hypot(b.point.x - origin.x, b.point.y - origin.y);
    return ta - tb;
  });
  return candidates[0]!;
}

/** Build a parametric AABB port from a center→point ray, if not a named stop. */
function portFromRayThrough(
  center: Point,
  through: Point,
  w: number,
  h: number,
): PortDefinition | null {
  const dir = { x: through.x - center.x, y: through.y - center.y };
  const hit = rayAabbExit(center, dir, w, h);
  if (hit === null) return null;
  const edgeLen = hit.edge === "n" || hit.edge === "s" ? w : h;
  if (nearNamedT(hit.t, edgeLen)) return null;
  return {
    id: encodeParametricPortId(hit.edge, hit.t),
    local: markerLocalFromEdgeT({ width: w, height: h }, hit.edge, hit.t),
  };
}

/**
 * Sample-set ray → offer port. Cardinal midpoints are skipped (seeded separately).
 * Diagonal samples map to named corners so exact lattice hits keep stable ids
 * without forcing corners into the offer when the ring has none nearby.
 */
function portFromSampleRay(
  center: Point,
  through: Point,
  w: number,
  h: number,
): PortDefinition | null {
  const dir = { x: through.x - center.x, y: through.y - center.y };
  const hit = rayAabbExit(center, dir, w, h);
  if (hit === null) return null;
  const edgeLen = hit.edge === "n" || hit.edge === "s" ? w : h;
  const epsT = coincidenceEpsilon(edgeLen) / Math.max(edgeLen, 1);
  if (nearMidT(hit.t, edgeLen)) return null;
  if (Math.abs(hit.t - 0) <= epsT) {
    const id = namedCornerForEdgeEnd(hit.edge, true);
    return { id, local: markerLocalFromEdgeT({ width: w, height: h }, hit.edge, 0) };
  }
  if (Math.abs(hit.t - 1) <= epsT) {
    const id = namedCornerForEdgeEnd(hit.edge, false);
    return { id, local: markerLocalFromEdgeT({ width: w, height: h }, hit.edge, 1) };
  }
  return {
    id: encodeParametricPortId(hit.edge, hit.t),
    local: markerLocalFromEdgeT({ width: w, height: h }, hit.edge, hit.t),
  };
}

/**
 * Even step count nearest to `localLen / localUnit` so spacing ≈ unit and the
 * geometric midpoint lands on a sample (avoids half-unit clustering around mid).
 */
function evenStepsForUniformFill(localLen: number, localUnit: number): number {
  const ideal = Math.max(2, Math.round(localLen / localUnit));
  if (ideal % 2 === 0) return ideal;
  const lo = Math.max(2, ideal - 1);
  const hi = ideal + 1;
  const errLo = Math.abs(localLen / lo - localUnit);
  const errHi = Math.abs(localLen / hi - localUnit);
  return errLo <= errHi ? lo : hi;
}

/**
 * Equal chord samples along an AABB outline segment — markers via AABB exit.
 */
function emitAabbOutlineEdge(
  out: PortDefinition[],
  seenIds: Set<string>,
  seenPositions: Set<string>,
  center: Point,
  start: Point,
  end: Point,
  w: number,
  h: number,
  scaleX: number,
  scaleY: number,
  effectiveGridUnit: number,
): void {
  const mid = midpoint(start, end);
  const spacingWorld = portOfferSpacing(effectiveGridUnit);
  const { localLen, worldLen, localUnit } = localChordTargetForSegment(
    start,
    end,
    scaleX,
    scaleY,
    spacingWorld,
  );

  const addThrough = (through: Point): void => {
    const port = portFromRayThrough(center, through, w, h);
    if (port !== null) {
      tryAdd(out, seenIds, seenPositions, port);
    }
  };

  addThrough(start);
  addThrough(end);

  if (!(effectiveGridUnit > 0) || worldLen < 2 * effectiveGridUnit) {
    addThrough(mid);
    return;
  }

  if (worldLen <= MAJOR_GRID_INTERVAL * effectiveGridUnit) {
    addThrough(mid);
    return;
  }

  const steps = evenStepsForUniformFill(localLen, localUnit);
  for (let i = 1; i < steps; i++) {
    addThrough(lerpPoint(start, end, i / steps));
  }
}

/**
 * Equal-chord interiors on a half-edge [start,end], excluding endpoints.
 * Returns chord `t` values in [0,1] mapped onto the parent edge via `t0`/`t1`.
 */
function emitEqualChordHalfEdge(
  addSample: (through: Point, edgeT: number) => void,
  start: Point,
  end: Point,
  t0: number,
  t1: number,
  scaleX: number,
  scaleY: number,
  spacingWorld: number,
  effectiveGridUnit: number,
): void {
  const { localLen, worldLen, localUnit } = localChordTargetForSegment(
    start,
    end,
    scaleX,
    scaleY,
    spacingWorld,
  );
  if (!(effectiveGridUnit > 0) || worldLen < 2 * effectiveGridUnit) {
    return;
  }
  if (worldLen <= (MAJOR_GRID_INTERVAL * effectiveGridUnit) / 2) {
    return;
  }
  const steps = evenStepsForUniformFill(localLen, localUnit);
  for (let i = 1; i < steps; i++) {
    const u = i / steps;
    const edgeT = t0 + (t1 - t0) * u;
    addSample(lerpPoint(start, end, u), edgeT);
  }
}

/**
 * Equal-chord samples on a polygon outline edge; markers on the circumcircle.
 * Shape-corner rays split the circle; the geometric midpoint anchors each edge
 * (deduped against already-seeded midpoints). Each half-edge is filled
 * independently so both sides of the mid arrow get the same count.
 */
function emitCircleOutlineEdge(
  out: PortDefinition[],
  seenIds: Set<string>,
  seenPositions: Set<string>,
  _center: Point,
  start: Point,
  end: Point,
  edgeIndex: number,
  w: number,
  h: number,
  scaleX: number,
  scaleY: number,
  effectiveGridUnit: number,
): void {
  const bounds = { width: w, height: h };
  const spacingWorld = portOfferSpacing(effectiveGridUnit);
  const { worldLen } = localChordTargetForSegment(
    start,
    end,
    scaleX,
    scaleY,
    spacingWorld,
  );

  const addSample = (through: Point, t: number): void => {
    const marker = markerOnCircumcircle(bounds, through);
    tryAdd(out, seenIds, seenPositions, {
      id: encodeOutlineEdgePortId(edgeIndex, t),
      local: marker,
    });
  };

  // Corners + midpoint first so half-edge interiors dedupe against them.
  addSample(start, 0);
  addSample(end, 1);
  const mid = midpoint(start, end);
  addSample(mid, 0.5);

  if (!(effectiveGridUnit > 0) || worldLen < 2 * effectiveGridUnit) {
    return;
  }
  if (worldLen <= MAJOR_GRID_INTERVAL * effectiveGridUnit) {
    return;
  }

  emitEqualChordHalfEdge(
    addSample,
    start,
    mid,
    0,
    0.5,
    scaleX,
    scaleY,
    spacingWorld,
    effectiveGridUnit,
  );
  emitEqualChordHalfEdge(
    addSample,
    mid,
    end,
    0.5,
    1,
    scaleX,
    scaleY,
    spacingWorld,
    effectiveGridUnit,
  );
}

function emitSampleSetRing(
  out: PortDefinition[],
  seenIds: Set<string>,
  seenPositions: Set<string>,
  center: Point,
  ring: readonly Point[],
  w: number,
  h: number,
): void {
  for (const vertex of ring) {
    const port = portFromSampleRay(center, vertex, w, h);
    if (port !== null) {
      tryAdd(out, seenIds, seenPositions, port);
    }
  }
}

/**
 * Build the Port_Offer_Set for a node at the given Effective_Grid_Unit.
 * Does not feed Port_Resolve — callers that need a stored id use
 * {@link resolvePortDefinition} / {@link resolvePortWorld}.
 *
 * When every outline edge is shorter than 2 × Effective_Grid_Unit in world
 * space (tiny shape at the current zoom), the offer is the four cardinals
 * only — corner dots are omitted so idle connect UI shows arrows alone.
 */
export function adaptivePerimeterPorts(
  node: NodeRecord,
  effectiveGridUnit: number,
  options: AdaptivePortsOptions = {},
): readonly PortDefinition[] {
  const w = node.bounds.width;
  const h = node.bounds.height;
  const unit = effectiveGridUnit;
  const scaleX = node.scaleX;
  const scaleY = node.scaleY;
  const center = { x: w / 2, y: h / 2 };
  const out: PortDefinition[] = [];
  const seenIds = new Set<string>();
  const seenPositions = new Set<string>();

  const namedAll = namedAabbPorts(w, h);
  const aabbCardinals = (): readonly PortDefinition[] =>
    namedAll.filter(
      (p) =>
        p.id === "north" || p.id === "east" || p.id === "south" || p.id === "west",
    );

  /**
   * Polygon edge midpoints on the circumcircle manifold — idle start arrows sit
   * here (perpendicular to each edge after outline projection).
   */
  const polygonEdgeMidpoints = (ringVerts: readonly Point[]): PortDefinition[] => {
    const bounds = { width: w, height: h };
    const mids: PortDefinition[] = [];
    for (let i = 0; i < ringVerts.length; i++) {
      const start = ringVerts[i]!;
      const end = ringVerts[(i + 1) % ringVerts.length]!;
      const mid = midpoint(start, end);
      mids.push({
        id: encodeOutlineEdgePortId(i, 0.5),
        local: markerOnCircumcircle(bounds, mid),
      });
    }
    return mids;
  };

  // Polygon: no named cardinals (N/E/S/W rays miss edge midpoints on diamonds /
  // triangles). Sample-set curves keep AABB cardinals. Default AABB ring seeds
  // corners + cardinals.
  const useCircleManifold =
    options.outlineRing !== undefined && options.ringIsSampleSet !== true;
  const seedNamed =
    options.ringIsSampleSet === true
      ? aabbCardinals()
      : useCircleManifold
        ? []
        : namedAll;
  for (const port of seedNamed) {
    tryAdd(out, seenIds, seenPositions, port);
  }

  if (!(unit > 0)) {
    if (useCircleManifold) {
      const ringEarly = options.outlineRing ?? aabbRing(w, h);
      for (const port of polygonEdgeMidpoints(ringEarly)) {
        tryAdd(out, seenIds, seenPositions, port);
      }
    }
    return out;
  }

  const ring = options.outlineRing ?? aabbRing(w, h);
  if (ring.length < 2) return out;

  /**
   * Tiny silhouette at this zoom → cardinals only (idle UI = arrows).
   * Sample-set rings use AABB world size (sample chords are intentionally
   * ~unit long and must not trigger this). Polygon rings use outline edges.
   */
  if (options.ringIsSampleSet === true) {
    const worldW = w * (Math.abs(scaleX) || 1);
    const worldH = h * (Math.abs(scaleY) || 1);
    // Same major-cell floor as polygon densify: default-sized curves stay cardinals-only.
    if (worldW <= MAJOR_GRID_INTERVAL * unit && worldH <= MAJOR_GRID_INTERVAL * unit) {
      return aabbCardinals();
    }
    emitSampleSetRing(out, seenIds, seenPositions, center, ring, w, h);
    return out;
  }

  let allEdgesShort = true;
  for (let i = 0; i < ring.length; i++) {
    const start = ring[i]!;
    const end = ring[(i + 1) % ring.length]!;
    const { worldLen } = localChordTargetForSegment(start, end, scaleX, scaleY, unit);
    if (worldLen >= 2 * unit) {
      allEdgesShort = false;
      break;
    }
  }
  if (allEdgesShort) {
    if (useCircleManifold) {
      for (const port of polygonEdgeMidpoints(ring)) {
        tryAdd(out, seenIds, seenPositions, port);
      }
      return out;
    }
    return aabbCardinals();
  }

  for (let i = 0; i < ring.length; i++) {
    const start = ring[i]!;
    const end = ring[(i + 1) % ring.length]!;
    if (useCircleManifold) {
      emitCircleOutlineEdge(
        out,
        seenIds,
        seenPositions,
        center,
        start,
        end,
        i,
        w,
        h,
        scaleX,
        scaleY,
        unit,
      );
    } else {
      emitAabbOutlineEdge(
        out,
        seenIds,
        seenPositions,
        center,
        start,
        end,
        w,
        h,
        scaleX,
        scaleY,
        unit,
      );
    }
  }

  return out;
}
