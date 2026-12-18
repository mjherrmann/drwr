/**
 * Computes the world-space axis-aligned bounds of exportable diagram content.
 */

import { boundingBoxOfPoints, getTransformedCorners } from "../geometry";
import type { IDiagramEngine } from "../engine/types";
import type { ConnectorRegistry, NodeRegistry } from "../plugins";
import { nodeLabelWorldPoints } from "../render/labelLayout";
import { buildRoutingContext } from "../render/scene";
import { effectiveDiagramDefaults, type DiagramDocument, type Point, type Rect } from "../types";
import { resolveExportScope } from "./exportScope";
import {
  DEFAULT_EXPORT_PADDING_PX,
  EMPTY_EXPORT_BOUNDS,
  type ExportScope,
} from "./types";

function expandRect(rect: Rect, paddingPx: number): Rect {
  return {
    x: rect.x - paddingPx,
    y: rect.y - paddingPx,
    width: rect.width + paddingPx * 2,
    height: rect.height + paddingPx * 2,
  };
}

function collectContentPoints(
  document: DiagramDocument,
  nodeRegistry: NodeRegistry,
  connectorRegistry: ConnectorRegistry,
): readonly Point[] {
  const points: Point[] = [];
  const defaults = effectiveDiagramDefaults(document);

  for (const node of document.nodes) {
    points.push(...getTransformedCorners(node));
    points.push(...nodeLabelWorldPoints(node, defaults));
  }

  for (const connector of document.connectors) {
    const def = connectorRegistry.get(connector.type);
    if (def === undefined) continue;
    const routing = buildRoutingContext(document, nodeRegistry, connector);
    if (routing === null) continue;
    const path = def.computePath(routing);
    points.push(...path.points);
  }

  return points;
}

/**
 * Compute padded export bounds for a document subset using the plugin registries.
 */
export function computeExportBoundsFromDocument(
  document: DiagramDocument,
  nodeRegistry: NodeRegistry,
  connectorRegistry: ConnectorRegistry,
  paddingPx: number = DEFAULT_EXPORT_PADDING_PX,
): Rect {
  const points = collectContentPoints(document, nodeRegistry, connectorRegistry);
  if (points.length === 0) {
    return EMPTY_EXPORT_BOUNDS;
  }

  const union = boundingBoxOfPoints(points);
  if (union.width === 0 && union.height === 0) {
    return EMPTY_EXPORT_BOUNDS;
  }

  return expandRect(union, paddingPx);
}

/**
 * Compute padded export bounds for the active document and scope.
 */
export function computeExportBounds(
  engine: IDiagramEngine,
  scope: ExportScope,
  paddingPx: number = DEFAULT_EXPORT_PADDING_PX,
): Rect {
  const document = engine.documentStore.getDocument();
  const scoped = resolveExportScope(document, engine.getSelection(), scope);
  const subset: DiagramDocument = {
    ...document,
    nodes: scoped.nodes,
    connectors: scoped.connectors,
  };
  return computeExportBoundsFromDocument(
    subset,
    engine.pluginHost.nodeRegistry,
    engine.pluginHost.connectorRegistry,
    paddingPx,
  );
}
