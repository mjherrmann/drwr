/**
 * NodeIndex — O(1) lookup of NodeRecord by NodeId via a Map.
 *
 * Validates: Requirements 7.1, 7.3, 7.5
 */

import type { NodeId, NodeRecord } from "../types";

/** O(1) node lookup interface. */
export interface INodeIndex {
  get(id: NodeId): NodeRecord | undefined;
  has(id: NodeId): boolean;
  readonly size: number;
  /** Rebuild from document nodes array. */
  rebuild(nodes: readonly NodeRecord[]): void;
  /** Incremental add. */
  add(node: NodeRecord): void;
  /** Incremental remove. */
  remove(id: NodeId): void;
  /** Incremental update (replace entry for id). */
  update(id: NodeId, node: NodeRecord): void;
}

/** Map-backed O(1) node index. */
export class NodeIndex implements INodeIndex {
  private readonly map = new Map<NodeId, NodeRecord>();

  get size(): number {
    return this.map.size;
  }

  get(id: NodeId): NodeRecord | undefined {
    return this.map.get(id);
  }

  has(id: NodeId): boolean {
    return this.map.has(id);
  }

  rebuild(nodes: readonly NodeRecord[]): void {
    this.map.clear();
    for (const node of nodes) {
      this.map.set(node.id, node);
    }
  }

  add(node: NodeRecord): void {
    this.map.set(node.id, node);
  }

  remove(id: NodeId): void {
    this.map.delete(id);
  }

  update(id: NodeId, node: NodeRecord): void {
    this.map.set(id, node);
  }
}
