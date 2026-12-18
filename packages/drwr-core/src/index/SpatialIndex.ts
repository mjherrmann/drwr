/**
 * SpatialIndex — R-tree backed spatial acceleration structure.
 *
 * Provides O(log n + k) range queries and nearest-neighbor queries over
 * node and connector bounding boxes. Uses rbush as the backing R-tree.
 *
 * Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.6
 */

import RBush from "rbush";

import type { ConnectorId, NodeId, Rect } from "../types";

/** Bounding-box item stored in the R-tree. */
export interface SpatialEntry {
  readonly id: NodeId | ConnectorId;
  readonly kind: "node" | "connector";
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface ISpatialIndex {
  /** Insert or update an element's bounding box. */
  upsert(entry: SpatialEntry): void;
  /** Remove an element by id. */
  remove(id: NodeId | ConnectorId): void;
  /** Return all entries whose AABB intersects the query rect. */
  queryRange(rect: Rect): readonly SpatialEntry[];
  /** Return entries within `radius` world units of `point`. */
  queryNearest(
    point: { x: number; y: number },
    radius: number,
  ): readonly SpatialEntry[];
  /** Rebuild from a full set of entries (bulk load after document replace). */
  rebuild(entries: readonly SpatialEntry[]): void;
  /** Number of entries currently indexed. */
  readonly size: number;
}

/**
 * Compute the shortest distance from a point to the nearest edge of an AABB.
 * Returns 0 when the point is inside the box.
 */
function distanceToAABB(
  px: number,
  py: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
): number {
  const dx = Math.max(minX - px, 0, px - maxX);
  const dy = Math.max(minY - py, 0, py - maxY);
  return Math.sqrt(dx * dx + dy * dy);
}

/** R-tree backed spatial index. */
export class SpatialIndex implements ISpatialIndex {
  private readonly tree = new RBush<SpatialEntry>();
  private readonly map = new Map<NodeId | ConnectorId, SpatialEntry>();

  get size(): number {
    return this.map.size;
  }

  upsert(entry: SpatialEntry): void {
    const existing = this.map.get(entry.id);
    if (existing) {
      this.tree.remove(existing);
    }
    this.map.set(entry.id, entry);
    this.tree.insert(entry);
  }

  remove(id: NodeId | ConnectorId): void {
    const existing = this.map.get(id);
    if (existing) {
      this.tree.remove(existing);
      this.map.delete(id);
    }
  }

  queryRange(rect: Rect): readonly SpatialEntry[] {
    return this.tree.search({
      minX: rect.x,
      minY: rect.y,
      maxX: rect.x + rect.width,
      maxY: rect.y + rect.height,
    });
  }

  queryNearest(
    point: { x: number; y: number },
    radius: number,
  ): readonly SpatialEntry[] {
    // Expand point to bounding box of the search circle
    const candidates = this.tree.search({
      minX: point.x - radius,
      minY: point.y - radius,
      maxX: point.x + radius,
      maxY: point.y + radius,
    });

    // Filter by actual Euclidean distance to nearest edge of each entry
    return candidates.filter(
      (entry) =>
        distanceToAABB(
          point.x,
          point.y,
          entry.minX,
          entry.minY,
          entry.maxX,
          entry.maxY,
        ) <= radius,
    );
  }

  rebuild(entries: readonly SpatialEntry[]): void {
    this.tree.clear();
    this.map.clear();
    for (const entry of entries) {
      this.map.set(entry.id, entry);
    }
    this.tree.load(entries as SpatialEntry[]);
  }
}
