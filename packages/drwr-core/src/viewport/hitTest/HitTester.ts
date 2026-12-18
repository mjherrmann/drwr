/**
 * Backend-agnostic hit testing over nodes and connectors.
 *
 * Collects all hits at a world point, sorts by the same stack order as paint
 * (ascending `zIndex`, connectors before nodes on ties, then insertion index),
 * and returns the topmost target.
 */

import { CONNECTOR_HIT_TOLERANCE } from "../../config";
import { buildRoutingContext, compareSceneDrawItems, type SceneDrawItem } from "../../render";
import { boundingBoxOfPoints } from "../../geometry/rect";
import { getTransformedCorners } from "../../geometry/transform";
import { screenSizeToWorld } from "../../geometry/viewport";
import type { ISpatialIndex } from "../../index/SpatialIndex";
import type { ConnectorRegistry, HitTarget, NodeRegistry } from "../../plugins";
import type { ConnectorId, ConnectorRecord, DiagramDocument, NodeId, Point, Rect } from "../../types";
import { nodeHitTest } from "./nodeHitTest";
import { pointNearPolyline } from "./pathSampling";
import {
  normalizeSelectionRect,
  rectsIntersect,
  segmentIntersectsRect,
  type RectHitResult,
} from "./rectHitTest";

export type { RectHitResult } from "./rectHitTest";

export interface HitTester {
  hitTest(worldPoint: Point, doc: DiagramDocument): HitTarget | null;
  hitTestRect(rect: Rect, doc: DiagramDocument): RectHitResult;
}

export interface DefaultHitTesterOptions {
  /** Connector path hit tolerance in screen pixels (converted via document zoom). */
  readonly connectorTolerance?: number;
  /** Optional spatial index for broadphase range queries in hitTestRect. */
  readonly spatialIndex?: ISpatialIndex;
}

interface CollectedHit {
  readonly target: HitTarget;
  readonly item: SceneDrawItem;
}

export class DefaultHitTester implements HitTester {
  private readonly connectorTolerance: number;
  private readonly spatialIndex: ISpatialIndex | undefined;

  constructor(
    private readonly nodeRegistry: NodeRegistry,
    private readonly connectorRegistry: ConnectorRegistry,
    options: DefaultHitTesterOptions = {},
  ) {
    this.connectorTolerance = options.connectorTolerance ?? CONNECTOR_HIT_TOLERANCE;
    this.spatialIndex = options.spatialIndex;
  }

  hitTest(worldPoint: Point, doc: DiagramDocument): HitTarget | null {
    // Use spatial index broadphase when available
    if (this.spatialIndex !== undefined && this.spatialIndex.size > 0) {
      return this.hitTestWithSpatialIndex(worldPoint, doc);
    }
    return this.hitTestFullScan(worldPoint, doc);
  }

  /** Broadphase via SpatialIndex point query, then fine-grained hit on candidates. */
  private hitTestWithSpatialIndex(worldPoint: Point, doc: DiagramDocument): HitTarget | null {
    // Expand point to a rect using connector tolerance converted to world space
    const toleranceWorld = screenSizeToWorld(this.connectorTolerance, doc.viewport.zoom);
    const queryRect: Rect = {
      x: worldPoint.x - toleranceWorld,
      y: worldPoint.y - toleranceWorld,
      width: toleranceWorld * 2,
      height: toleranceWorld * 2,
    };
    const candidates = this.spatialIndex!.queryRange(queryRect);

    const candidateNodeIds = new Set<NodeId>();
    const candidateConnectorIds = new Set<ConnectorId>();
    for (const entry of candidates) {
      if (entry.kind === "node") {
        candidateNodeIds.add(entry.id as NodeId);
      } else {
        candidateConnectorIds.add(entry.id as ConnectorId);
      }
    }

    const hits: CollectedHit[] = [];

    doc.connectors.forEach((connector, index) => {
      if (!candidateConnectorIds.has(connector.id)) return;
      if (this.connectorHits(worldPoint, connector, doc)) {
        hits.push({
          target: { kind: "connector", connectorId: connector.id },
          item: { kind: "connector", connector, zIndex: connector.zIndex, index },
        });
      }
    });

    doc.nodes.forEach((node, index) => {
      if (!candidateNodeIds.has(node.id)) return;
      if (nodeHitTest(node, worldPoint, this.nodeRegistry)) {
        hits.push({
          target: { kind: "node", nodeId: node.id },
          item: { kind: "node", node, zIndex: node.zIndex, index },
        });
      }
    });

    if (hits.length === 0) return null;
    hits.sort((a, b) => compareSceneDrawItems(a.item, b.item));
    return hits[hits.length - 1]!.target;
  }

  /** Fallback: linear scan over all nodes and connectors for point hit test. */
  private hitTestFullScan(worldPoint: Point, doc: DiagramDocument): HitTarget | null {
    const hits: CollectedHit[] = [];

    doc.connectors.forEach((connector, index) => {
      if (this.connectorHits(worldPoint, connector, doc)) {
        hits.push({
          target: { kind: "connector", connectorId: connector.id },
          item: { kind: "connector", connector, zIndex: connector.zIndex, index },
        });
      }
    });

    doc.nodes.forEach((node, index) => {
      if (nodeHitTest(node, worldPoint, this.nodeRegistry)) {
        hits.push({
          target: { kind: "node", nodeId: node.id },
          item: { kind: "node", node, zIndex: node.zIndex, index },
        });
      }
    });

    if (hits.length === 0) return null;
    hits.sort((a, b) => compareSceneDrawItems(a.item, b.item));
    return hits[hits.length - 1]!.target;
  }

  hitTestRect(rect: Rect, doc: DiagramDocument): RectHitResult {
    const normalized = normalizeSelectionRect(
      { x: rect.x, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height },
    );
    if (normalized.width === 0 || normalized.height === 0) {
      return { nodeIds: [], connectorIds: [] };
    }

    // Use spatial index as broadphase when available
    if (this.spatialIndex !== undefined && this.spatialIndex.size > 0) {
      return this.hitTestRectWithSpatialIndex(normalized, doc);
    }

    return this.hitTestRectFullScan(normalized, doc);
  }

  /** Broadphase via SpatialIndex, then fine-grained intersection on candidates. */
  private hitTestRectWithSpatialIndex(rect: Rect, doc: DiagramDocument): RectHitResult {
    const candidates = this.spatialIndex!.queryRange(rect);

    const candidateNodeIds = new Set<NodeId>();
    const candidateConnectorIds = new Set<ConnectorId>();
    for (const entry of candidates) {
      if (entry.kind === "node") {
        candidateNodeIds.add(entry.id as NodeId);
      } else {
        candidateConnectorIds.add(entry.id as ConnectorId);
      }
    }

    const nodeIds: NodeId[] = [];
    const connectorIds: ConnectorId[] = [];

    for (const connector of doc.connectors) {
      if (!candidateConnectorIds.has(connector.id)) continue;
      if (this.connectorIntersectsRect(connector, doc, rect)) {
        connectorIds.push(connector.id);
      }
    }

    for (const node of doc.nodes) {
      if (!candidateNodeIds.has(node.id)) continue;
      const aabb = boundingBoxOfPoints(getTransformedCorners(node));
      if (rectsIntersect(aabb, rect)) {
        nodeIds.push(node.id);
      }
    }

    return { nodeIds, connectorIds };
  }

  /** Fallback: linear scan over all nodes and connectors. */
  private hitTestRectFullScan(rect: Rect, doc: DiagramDocument): RectHitResult {
    const nodeIds: NodeId[] = [];
    const connectorIds: ConnectorId[] = [];

    for (const connector of doc.connectors) {
      if (this.connectorIntersectsRect(connector, doc, rect)) {
        connectorIds.push(connector.id);
      }
    }

    for (const node of doc.nodes) {
      const aabb = boundingBoxOfPoints(getTransformedCorners(node));
      if (rectsIntersect(aabb, rect)) {
        nodeIds.push(node.id);
      }
    }

    return { nodeIds, connectorIds };
  }

  private connectorIntersectsRect(
    connector: ConnectorRecord,
    doc: DiagramDocument,
    rect: Rect,
  ): boolean {
    const def = this.connectorRegistry.get(connector.type);
    if (def === undefined) return false;
    const routing = buildRoutingContext(doc, this.nodeRegistry, connector);
    if (routing === null) return false;
    const path = def.computePath(routing);
    for (let i = 1; i < path.points.length; i += 1) {
      const start = path.points[i - 1]!;
      const end = path.points[i]!;
      if (segmentIntersectsRect(start, end, rect)) return true;
    }
    return false;
  }

  private connectorHits(
    worldPoint: Point,
    connector: ConnectorRecord,
    doc: DiagramDocument,
  ): boolean {
    const def = this.connectorRegistry.get(connector.type);
    if (def === undefined) return false;
    const routing = buildRoutingContext(doc, this.nodeRegistry, connector);
    if (routing === null) return false;
    const path = def.computePath(routing);
    const tolerance = screenSizeToWorld(this.connectorTolerance, doc.viewport.zoom);
    return pointNearPolyline(worldPoint, path.points, tolerance);
  }
}
