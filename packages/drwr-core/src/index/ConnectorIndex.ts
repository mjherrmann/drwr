/**
 * ConnectorIndex — O(1) lookup of ConnectorRecord by ConnectorId via a Map.
 *
 * Validates: Requirements 7.2, 7.4, 7.5, 7.6
 */

import type { ConnectorId, ConnectorRecord } from "../types";

/** O(1) connector lookup interface. */
export interface IConnectorIndex {
  get(id: ConnectorId): ConnectorRecord | undefined;
  has(id: ConnectorId): boolean;
  readonly size: number;
  /** Rebuild from document connectors array. */
  rebuild(connectors: readonly ConnectorRecord[]): void;
  /** Incremental add. */
  add(connector: ConnectorRecord): void;
  /** Incremental remove. */
  remove(id: ConnectorId): void;
  /** Incremental update (replace entry for id). */
  update(id: ConnectorId, connector: ConnectorRecord): void;
}

/** Map-backed O(1) connector index. */
export class ConnectorIndex implements IConnectorIndex {
  private readonly map = new Map<ConnectorId, ConnectorRecord>();

  get size(): number {
    return this.map.size;
  }

  get(id: ConnectorId): ConnectorRecord | undefined {
    return this.map.get(id);
  }

  has(id: ConnectorId): boolean {
    return this.map.has(id);
  }

  rebuild(connectors: readonly ConnectorRecord[]): void {
    this.map.clear();
    for (const connector of connectors) {
      this.map.set(connector.id, connector);
    }
  }

  add(connector: ConnectorRecord): void {
    this.map.set(connector.id, connector);
  }

  remove(id: ConnectorId): void {
    this.map.delete(id);
  }

  update(id: ConnectorId, connector: ConnectorRecord): void {
    this.map.set(id, connector);
  }
}
