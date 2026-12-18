/**
 * Projects AABB port markers onto each basic shape's visible outline.
 *
 * The ray from the port marker toward the node center intersects the shape
 * silhouette; that intersection is the connector attachment point.
 */

import type { NodeRecord, Point } from "@drwr/core";

import { postitBodyVertices } from "../shapes/postit";
import {
  FLAT_TOP_START_ANGLE,
  regularPolygonVertices,
} from "../shapes/regularPolygon";
import {
  polygonOutlineNormal,
  projectPolygonAttachment,
} from "./polygonOutline";

export {
  polygonOutlineHandlers,
  polygonOutlineNormal,
  projectPolygonAttachment,
  type OutlineVerticesFn,
} from "./polygonOutline";

const EPS = 1e-6;

export type OutlineProjector = (
  marker: Point,
  center: Point,
  bounds: { readonly width: number; readonly height: number },
) => Point;

function normalize(v: Point): Point {
  const len = Math.hypot(v.x, v.y);
  return len === 0 ? v : { x: v.x / len, y: v.y / len };
}

function nodeCenter(bounds: { readonly width: number; readonly height: number }): Point {
  return { x: bounds.width / 2, y: bounds.height / 2 };
}

function isOnEllipse(point: Point, center: Point, rx: number, ry: number): boolean {
  const dx = (point.x - center.x) / rx;
  const dy = (point.y - center.y) / ry;
  return Math.abs(dx * dx + dy * dy - 1) <= EPS;
}

function raySegmentIntersection(
  origin: Point,
  dir: Point,
  segA: Point,
  segB: Point,
): number | null {
  const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx;
  const sdx = segB.x - segA.x;
  const sdy = segB.y - segA.y;
  const denom = cross(dir.x, dir.y, sdx, sdy);
  if (Math.abs(denom) < EPS) return null;

  const ox = segA.x - origin.x;
  const oy = segA.y - origin.y;
  const t = cross(ox, oy, sdx, sdy) / denom;
  const s = cross(ox, oy, dir.x, dir.y) / denom;

  if (t >= -EPS && t <= 1 + EPS && s >= -EPS && s <= 1 + EPS) {
    return Math.max(0, t);
  }
  return null;
}

function pointOnRay(origin: Point, dir: Point, t: number): Point {
  return { x: origin.x + dir.x * t, y: origin.y + dir.y * t };
}

function smallestRayHit(hits: readonly (number | null)[]): number | null {
  let best: number | null = null;
  for (const t of hits) {
    if (t === null) continue;
    if (best === null || t < best) best = t;
  }
  return best;
}

/** Square and rectangle: the AABB is the visible outline. */
export function projectAabbAttachment(marker: Point): Point {
  return marker;
}

function projectRayToEllipse(
  marker: Point,
  center: Point,
  ellipseCenter: Point,
  rx: number,
  ry: number,
): Point | null {
  if (isOnEllipse(marker, ellipseCenter, rx, ry)) {
    return marker;
  }

  const dx = center.x - marker.x;
  const dy = center.y - marker.y;
  const mx = marker.x - ellipseCenter.x;
  const my = marker.y - ellipseCenter.y;
  const invRx2 = 1 / (rx * rx);
  const invRy2 = 1 / (ry * ry);

  const a = dx * dx * invRx2 + dy * dy * invRy2;
  const b = 2 * (mx * dx * invRx2 + my * dy * invRy2);
  const c = mx * mx * invRx2 + my * my * invRy2 - 1;

  const disc = b * b - 4 * a * c;
  if (disc < 0 || Math.abs(a) < EPS) return null;

  const sqrt = Math.sqrt(disc);
  const t1 = (-b - sqrt) / (2 * a);
  const t2 = (-b + sqrt) / (2 * a);
  const t = smallestRayHit([t1, t2]);
  if (t === null) return null;
  return pointOnRay(marker, { x: dx, y: dy }, t);
}

export function projectEllipseAttachment(
  marker: Point,
  center: Point,
  bounds: { readonly width: number; readonly height: number },
): Point {
  const cx = bounds.width / 2;
  const cy = bounds.height / 2;
  const rx = bounds.width / 2;
  const ry = bounds.height / 2;
  return (
    projectRayToEllipse(marker, center, { x: cx, y: cy }, rx, ry) ?? marker
  );
}

function triangleVertices(width: number, height: number): readonly Point[] {
  return [
    { x: width / 2, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
}

function diamondVertices(width: number, height: number): readonly Point[] {
  const cx = width / 2;
  const cy = height / 2;
  return [
    { x: cx, y: 0 },
    { x: width, y: cy },
    { x: cx, y: height },
    { x: 0, y: cy },
  ];
}

/** Keep in sync with parallelogram.ts — local copy avoids a shapes↔ports import cycle. */
function parallelogramVertices(width: number, height: number): readonly Point[] {
  const skew = Math.min(width * 0.35, width * 0.45);
  return [
    { x: skew, y: 0 },
    { x: width, y: 0 },
    { x: width - skew, y: height },
    { x: 0, y: height },
  ];
}

function cylinderRadii(width: number, height: number): { rx: number; ry: number } {
  const rx = width / 2;
  const ry = Math.min(height * 0.12, rx);
  return { rx, ry };
}

function rayParameter(origin: Point, dir: Point, point: Point): number | null {
  const lenSq = dir.x * dir.x + dir.y * dir.y;
  if (lenSq < EPS) return null;
  return ((point.x - origin.x) * dir.x + (point.y - origin.y) * dir.y) / lenSq;
}

export function projectCylinderAttachment(
  marker: Point,
  center: Point,
  bounds: { readonly width: number; readonly height: number },
): Point {
  const { width, height } = bounds;
  const { rx, ry } = cylinderRadii(width, height);
  const topCenter = { x: rx, y: ry };
  const bottomCenter = { x: rx, y: height - ry };

  const dx = center.x - marker.x;
  const dy = center.y - marker.y;
  const dir = { x: dx, y: dy };
  const hits: (number | null)[] = [];

  const topHit = projectRayToEllipse(marker, center, topCenter, rx, ry);
  if (topHit !== null) {
    const t = rayParameter(marker, dir, topHit);
    if (t !== null && t >= -EPS && t <= 1 + EPS) hits.push(Math.max(0, t));
  }

  const bottomHit = projectRayToEllipse(marker, center, bottomCenter, rx, ry);
  if (bottomHit !== null && bottomHit.y >= bottomCenter.y - EPS) {
    const t = rayParameter(marker, dir, bottomHit);
    if (t !== null && t >= -EPS && t <= 1 + EPS) hits.push(Math.max(0, t));
  }

  hits.push(
    raySegmentIntersection(marker, dir, { x: 0, y: ry }, { x: 0, y: height - ry }),
  );
  hits.push(
    raySegmentIntersection(marker, dir, { x: width, y: ry }, { x: width, y: height - ry }),
  );

  const best = smallestRayHit(hits);
  if (best === null) return marker;
  return pointOnRay(marker, dir, best);
}

function pentagonVertices(width: number, height: number): readonly Point[] {
  return regularPolygonVertices(width, height, 5);
}

function hexagonVertices(width: number, height: number): readonly Point[] {
  return regularPolygonVertices(width, height, 6, FLAT_TOP_START_ANGLE(6));
}

function octagonVertices(width: number, height: number): readonly Point[] {
  return regularPolygonVertices(width, height, 8, FLAT_TOP_START_ANGLE(8));
}

const OUTLINE_PROJECTORS: Readonly<Record<string, OutlineProjector>> = {
  square: (marker) => projectAabbAttachment(marker),
  rectangle: (marker) => projectAabbAttachment(marker),
  circle: projectEllipseAttachment,
  diamond: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, diamondVertices(bounds.width, bounds.height)),
  parallelogram: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, parallelogramVertices(bounds.width, bounds.height)),
  triangle: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, triangleVertices(bounds.width, bounds.height)),
  pentagon: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, pentagonVertices(bounds.width, bounds.height)),
  hexagon: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, hexagonVertices(bounds.width, bounds.height)),
  octagon: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, octagonVertices(bounds.width, bounds.height)),
  cylinder: projectCylinderAttachment,
  postit: (marker, center, bounds) =>
    projectPolygonAttachment(marker, center, postitBodyVertices(bounds.width, bounds.height)),
};

const POLYGON_OUTLINE_VERTICES: Readonly<
  Record<string, (width: number, height: number) => readonly Point[]>
> = {
  diamond: diamondVertices,
  parallelogram: parallelogramVertices,
  triangle: triangleVertices,
  pentagon: pentagonVertices,
  hexagon: hexagonVertices,
  octagon: octagonVertices,
  postit: postitBodyVertices,
};

/** Ray from marker toward node center; first intersection with the shape outline. */
export function projectPortAttachment(node: NodeRecord, markerLocal: Point): Point {
  const center = nodeCenter(node.bounds);
  const projector = OUTLINE_PROJECTORS[node.type] ?? projectAabbAttachment;
  return projector(markerLocal, center, node.bounds);
}

/** Outward normal on the shape outline at a projected attachment point (local space). */
export function outlineOutwardNormal(node: NodeRecord, attachmentLocal: Point): Point | null {
  const center = nodeCenter(node.bounds);
  const { width, height } = node.bounds;

  if (node.type === "square" || node.type === "rectangle") {
    return null;
  }

  if (node.type === "circle") {
    return normalize({
      x: attachmentLocal.x - center.x,
      y: attachmentLocal.y - center.y,
    });
  }

  const polygonVertices = POLYGON_OUTLINE_VERTICES[node.type];
  if (polygonVertices !== undefined) {
    return polygonOutlineNormal(attachmentLocal, center, polygonVertices(width, height));
  }

  if (node.type === "cylinder") {
    const { rx, ry } = cylinderRadii(width, height);
    const topCenter = { x: rx, y: ry };
    const bottomCenter = { x: rx, y: height - ry };
    if (isOnEllipse(attachmentLocal, topCenter, rx, ry)) {
      return normalize({
        x: attachmentLocal.x - topCenter.x,
        y: attachmentLocal.y - topCenter.y,
      });
    }
    if (
      isOnEllipse(attachmentLocal, bottomCenter, rx, ry) &&
      attachmentLocal.y >= bottomCenter.y - EPS
    ) {
      return normalize({
        x: attachmentLocal.x - bottomCenter.x,
        y: attachmentLocal.y - bottomCenter.y,
      });
    }
    if (Math.abs(attachmentLocal.x) <= EPS) return { x: -1, y: 0 };
    if (Math.abs(attachmentLocal.x - width) <= EPS) return { x: 1, y: 0 };
  }

  return null;
}
