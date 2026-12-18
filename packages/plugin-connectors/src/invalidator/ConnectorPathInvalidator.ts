/**
 * Connector path invalidation on node transform.
 *
 * When a node is moved, rotated, or scaled, every attached connector's path must
 * be recomputed from the node's new world-space port positions and tangents
 * (Requirements 13.9, 13.10, 15.8). The connector's `waypoints` array is a
 * document field and is never mutated here — only the derived Path_Geometry is
 * refreshed (Property 7a).
 *
 * The invalidator caches the recomputed geometry keyed by connector id so hit
 * testing and renderers can reuse it. The render surfaces still recompute paths
 * per frame, so this cache is an optimization and a testable unit rather than the
 * sole source of connector geometry.
 */

import { buildRoutingContext, endpointAttachesToNode } from "@drwr/core";
import type {
  ConnectorId,
  ConnectorRegistry,
  DiagramDocument,
  IDiagramEngine,
  NodeId,
  NodeRegistry,
} from "@drwr/core";

import type { ConnectorPathGeometry } from "../routing/pathGeometry";

export interface ConnectorPathInvalidator {
  /** Connector ids attached to `nodeId` as source or target. */
  findAttachedConnectors(doc: DiagramDocument, nodeId: NodeId): readonly ConnectorId[];
  /** Recompute and cache paths for every connector attached to `nodeId`. */
  invalidateForNode(engine: IDiagramEngine, nodeId: NodeId): void;
  /** The most recently computed geometry for `connectorId`, if any. */
  getPath(connectorId: ConnectorId): ConnectorPathGeometry | undefined;
}

export class DefaultConnectorPathInvalidator implements ConnectorPathInvalidator {
  private readonly cache = new Map<ConnectorId, ConnectorPathGeometry>();

  constructor(
    private readonly nodeRegistry: NodeRegistry,
    private readonly connectorRegistry: ConnectorRegistry,
  ) {}

  findAttachedConnectors(doc: DiagramDocument, nodeId: NodeId): readonly ConnectorId[] {
    return doc.connectors
      .filter(
        (connector) =>
          endpointAttachesToNode(connector.source, nodeId) ||
          endpointAttachesToNode(connector.target, nodeId),
      )
      .map((connector) => connector.id);
  }

  invalidateForNode(engine: IDiagramEngine, nodeId: NodeId): void {
    const doc = engine.documentStore.getDocument();
    for (const connectorId of this.findAttachedConnectors(doc, nodeId)) {
      const connector = doc.connectors.find((candidate) => candidate.id === connectorId);
      if (connector === undefined) continue;
      const def = this.connectorRegistry.get(connector.type);
      if (def === undefined) continue;
      const routing = buildRoutingContext(doc, this.nodeRegistry, connector);
      if (routing === null) continue;
      this.cache.set(connectorId, def.computePath(routing) as ConnectorPathGeometry);
    }
  }

  getPath(connectorId: ConnectorId): ConnectorPathGeometry | undefined {
    return this.cache.get(connectorId);
  }
}
