/**
 * Shared fixtures for connector tests: a node registry populated with the basic
 * shapes, a connector registry with the `default` type, and helpers to build
 * documents and routing contexts. Not part of the published bundle (only reached
 * from test files).
 */

import {
  DefaultConnectorRegistry,
  DefaultNodeRegistry,
  asConnectorId,
  asNodeId,
  buildRoutingContext,
  createEmptyDocument,
  createNodeRecord,
  effectiveDiagramDefaults,
  freeEndpoint,
  isFreeEndpoint,
  portEndpoint,
  type ConnectPreviewState,
  type ConnectorRecord,
  type ConnectorRouting,
  type DiagramDocument,
  type DiagramLabel,
  type EndpointRef,
  type NodeId,
  type NodeRecord,
  type NodeRegistry,
  type Point,
  type RoutingContext,
} from "@drwr/core";
import { createBasicShapeNodeTypes } from "@drwr/plugin-shapes-basic";

import { DEFAULT_CONNECTOR_STYLE } from "./config";
import { defaultConnectorType } from "./connectorType";
import { buildCreateConnectPreview } from "./tools/connectPreviewBuilder";

/** Coerce legacy `{ nodeId, portId? }` fixtures into a typed EndpointRef. */
export function asEndpoint(raw: EndpointRef | { nodeId: NodeId; portId?: string }): EndpointRef {
  if ("kind" in raw) {
    if (isFreeEndpoint(raw)) return freeEndpoint(raw.position);
    return portEndpoint(raw.nodeId, raw.portId);
  }
  return portEndpoint(raw.nodeId, raw.portId);
}

export function makeNodeRegistry(): DefaultNodeRegistry {
  const registry = new DefaultNodeRegistry();
  for (const def of createBasicShapeNodeTypes()) {
    registry.register(def);
  }
  return registry;
}

export function makeConnectorRegistry(): DefaultConnectorRegistry {
  const registry = new DefaultConnectorRegistry();
  registry.register(defaultConnectorType);
  return registry;
}

export interface NodeOptions {
  readonly type?: string;
  readonly rotation?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly zIndex?: number;
}

export function squareNode(
  id: string,
  bounds: { x: number; y: number; width: number; height: number },
  options: NodeOptions = {},
): NodeRecord {
  return createNodeRecord({
    id: asNodeId(id),
    type: options.type ?? "square",
    bounds,
    rotation: options.rotation ?? 0,
    scaleX: options.scaleX ?? 1,
    scaleY: options.scaleY ?? 1,
    zIndex: options.zIndex ?? 0,
  });
}

export function connectorRecord(
  source: EndpointRef | { nodeId: NodeId; portId?: string },
  target: EndpointRef | { nodeId: NodeId; portId?: string },
  routing: ConnectorRouting = "straight",
  waypoints: readonly Point[] = [],
  id = "c1",
): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "default",
    source: asEndpoint(source),
    target: asEndpoint(target),
    routing,
    waypoints,
    zIndex: 0,
    style: DEFAULT_CONNECTOR_STYLE,
  };
}

export function makeDocument(
  nodes: readonly NodeRecord[],
  connectors: readonly ConnectorRecord[] = [],
): DiagramDocument {
  const doc = createEmptyDocument();
  const fallback = effectiveDiagramDefaults(doc);
  const normalizeLabel = (label: DiagramLabel): DiagramLabel => {
    let next = label;
    if (next.fontSize === undefined) {
      next = { ...next, fontSize: fallback.labelFontSize };
    }
    if (next.fontFamily === undefined) {
      next = { ...next, fontFamily: fallback.labelFontFamily };
    }
    if (next.fontWeight === undefined) {
      next = { ...next, fontWeight: fallback.labelFontWeight };
    }
    if (next.color === undefined) {
      next = { ...next, color: fallback.labelColor };
    }
    return next;
  };
  return {
    ...doc,
    nodes: nodes.map((node) => ({ ...node, label: normalizeLabel(node.label) })),
    connectors: connectors.map((connector) =>
      connector.label === undefined
        ? connector
        : { ...connector, label: normalizeLabel(connector.label) },
    ),
  };
}

export function routingContext(
  doc: DiagramDocument,
  registry: NodeRegistry,
  connector: ConnectorRecord,
): RoutingContext {
  const ctx = buildRoutingContext(doc, registry, connector);
  if (ctx === null) {
    throw new Error("routingContext: buildRoutingContext returned null (endpoints unresolved)");
  }
  return ctx;
}

/** Minimal create-drag preview for overlay and preview-state tests. */
export function sampleConnectPreview(
  overrides: {
    readonly sourceNodeId?: NodeId;
    readonly sourcePortId?: string;
    readonly sourcePosition?: Point;
    readonly pointerWorld?: Point;
    readonly nearestTarget?: ConnectPreviewState["nearestTarget"];
    readonly routing?: ConnectorRouting;
  } = {},
): ConnectPreviewState {
  const sourceNodeId = overrides.sourceNodeId ?? asNodeId("n1");
  const source = portEndpoint(sourceNodeId, overrides.sourcePortId ?? "east");
  const sourcePosition = overrides.sourcePosition ?? { x: 80, y: 40 };
  const pointerWorld = overrides.pointerWorld ?? { x: 120, y: 60 };
  const preview = buildCreateConnectPreview({
    source,
    sourcePosition,
    pointerWorld,
    nearestTarget: overrides.nearestTarget ?? null,
    defaults: { routing: overrides.routing ?? "bezier", arrowEnd: "triangle", arrowStart: "none" },
    strokeWidth: 1,
  });
  return preview;
}
