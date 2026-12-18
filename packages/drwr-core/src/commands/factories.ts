/**
 * Command factory helpers.
 *
 * Factories construct commands with a narrowed return type and, where a command
 * needs the current value for its inverse (previous bounds, style, label, …),
 * read it from the Document_Store at build time. The engine uses
 * {@link buildRemoveNodeSnapshot} to capture a node plus connector detach patches
 * for a single-entry composite delete.
 */

import { normalizeAngle } from "../geometry";
import { endpointNodeId, endpointRefsEqual } from "../geometry/endpoints";
import type { RemoveNodeSnapshot, SceneZIndexEntry } from "../history";
import type { NodeRegistry } from "../plugins/types";
import { isLeafInsideLockedUnit } from "../selection/lockGates";
import type { IDocumentStore } from "../store";
import type {
  ArrowHeadKind,
  ConnectorId,
  ConnectorRecord,
  ConnectorRouting,
  ConnectorStyle,
  DiagramLabel,
  EndpointRef,
  LabelHorizontalAlign,
  LabelVerticalAlign,
  NodeId,
  NodeRecord,
  Point,
  Rect,
  ScaleAxis,
  ShapeStyle,
} from "../types";
import { effectiveDiagramDefaults } from "../types";
import { requireConnector, requireNode, waypointAt } from "./access";
import { collectAttachedConnectors } from "./detachConnectorEnds";
import { AddNodeCommand, MoveNodeCommand, RemoveNodeCommand } from "./nodeCommands";
import { RotateNodeByCommand, SetNodeRotationCommand } from "./rotation/rotationCommands";
import { ResizeNodeCommand, type NodeResizePose } from "./scale/resizeCommands";
import { ScaleNodeByCommand, SetNodeScaleCommand } from "./scale/scaleCommands";
import {
  SetLabelCommand,
  UpdateConnectorStyleCommand,
  UpdateConnectorZIndexCommand,
  UpdateNodeStyleCommand,
  UpdateNodeZIndexCommand,
} from "./styleCommands";
import {
  AddConnectorCommand,
  AddWaypointCommand,
  MoveWaypointCommand,
  RemoveConnectorCommand,
  RemoveWaypointCommand,
  UpdateConnectorArrowsCommand,
  UpdateConnectorEndpointCommand,
  UpdateConnectorRoutingCommand,
} from "./connectorCommands";

function coerceLockedLabelAlignment(
  node: NodeRecord,
  label: DiagramLabel,
  registry: NodeRegistry | undefined,
): DiagramLabel {
  const lock = registry?.get(node.type)?.lockLabelAlignment;
  if (lock === undefined) return label;
  return { ...label, align: lock.align, verticalAlign: lock.verticalAlign };
}

function nodeSupportsRotation(
  node: NodeRecord,
  registry: NodeRegistry | undefined,
): boolean {
  return registry?.get(node.type)?.supportsRotation !== false;
}

/** Capture a node and connectors attached to it (they will be removed). */
export function buildRemoveNodeSnapshot(
  store: IDocumentStore,
  nodeId: NodeId,
  _nodeRegistry: NodeRegistry,
): RemoveNodeSnapshot {
  const node = requireNode(store, nodeId, "buildRemoveNodeSnapshot");
  const deletedNodeIds = new Set([nodeId]);
  const removedConnectors = collectAttachedConnectors(store, deletedNodeIds);
  return { node, removedConnectors, detachedConnectors: [] };
}

export function createAddNodeCommand(
  node: NodeRecord,
  label = "Add node",
  zAdjustments: readonly SceneZIndexEntry[] = [],
): AddNodeCommand {
  return new AddNodeCommand(node, label, zAdjustments);
}

export function createRemoveNodeCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  nodeRegistry: NodeRegistry,
): RemoveNodeCommand {
  return new RemoveNodeCommand(nodeId, buildRemoveNodeSnapshot(store, nodeId, nodeRegistry));
}

export function createMoveNodeCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newBounds: Rect,
): MoveNodeCommand {
  const node = requireNode(store, nodeId, "createMoveNodeCommand");
  return new MoveNodeCommand(nodeId, node.bounds, newBounds);
}

export function createSetNodeRotationCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newRotation: number,
  registry?: NodeRegistry,
): SetNodeRotationCommand {
  const node = requireNode(store, nodeId, "createSetNodeRotationCommand");
  if (!nodeSupportsRotation(node, registry)) {
    return new SetNodeRotationCommand(nodeId, node.rotation, node.rotation);
  }
  return new SetNodeRotationCommand(nodeId, node.rotation, normalizeAngle(newRotation));
}

export function createRotateNodeByCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  deltaDeg: number,
  registry?: NodeRegistry,
): RotateNodeByCommand {
  const node = requireNode(store, nodeId, "createRotateNodeByCommand");
  if (!nodeSupportsRotation(node, registry)) {
    return new RotateNodeByCommand(nodeId, 0, node.rotation, node.rotation);
  }
  return new RotateNodeByCommand(
    nodeId,
    deltaDeg,
    node.rotation,
    normalizeAngle(node.rotation + deltaDeg),
  );
}

export function createSetNodeScaleCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newScaleX: number,
  newScaleY: number,
  axis?: ScaleAxis,
): SetNodeScaleCommand {
  const node = requireNode(store, nodeId, "createSetNodeScaleCommand");
  return new SetNodeScaleCommand(nodeId, node.scaleX, node.scaleY, newScaleX, newScaleY, axis);
}

export function createScaleNodeByCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  axis: ScaleAxis,
  newScaleX: number,
  newScaleY: number,
): ScaleNodeByCommand {
  const node = requireNode(store, nodeId, "createScaleNodeByCommand");
  return new ScaleNodeByCommand(nodeId, axis, node.scaleX, node.scaleY, newScaleX, newScaleY);
}

export function createResizeNodeCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  nextPose: NodeResizePose,
  axis: ScaleAxis,
): ResizeNodeCommand {
  const node = requireNode(store, nodeId, "createResizeNodeCommand");
  const previous: NodeResizePose = {
    scaleX: node.scaleX,
    scaleY: node.scaleY,
    boundsX: node.bounds.x,
    boundsY: node.bounds.y,
  };
  return new ResizeNodeCommand(nodeId, previous, nextPose, axis);
}

export function createUpdateNodeStyleCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  patch: Partial<ShapeStyle>,
): UpdateNodeStyleCommand {
  const node = requireNode(store, nodeId, "createUpdateNodeStyleCommand");
  return new UpdateNodeStyleCommand(nodeId, patch, node.style);
}

export function createUpdateConnectorStyleCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  patch: Partial<ConnectorStyle>,
): UpdateConnectorStyleCommand {
  const connector = requireConnector(store, connectorId, "createUpdateConnectorStyleCommand");
  return new UpdateConnectorStyleCommand(connectorId, patch, connector.style);
}

export function createUpdateNodeZIndexCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newZIndex: number,
): UpdateNodeZIndexCommand {
  const node = requireNode(store, nodeId, "createUpdateNodeZIndexCommand");
  return new UpdateNodeZIndexCommand(nodeId, node.zIndex, newZIndex);
}

export function createUpdateConnectorZIndexCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  newZIndex: number,
): UpdateConnectorZIndexCommand {
  const connector = requireConnector(store, connectorId, "createUpdateConnectorZIndexCommand");
  return new UpdateConnectorZIndexCommand(connectorId, connector.zIndex, newZIndex);
}

export function createSetNodeLabelCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  newLabel: DiagramLabel,
  registry?: NodeRegistry,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelCommand");
  const coerced = coerceLockedLabelAlignment(node, newLabel, registry);
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, coerced);
}

export function createSetConnectorLabelCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  newLabel: DiagramLabel | undefined,
): SetLabelCommand {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelCommand");
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Merge text commit preserving offset, alignment, and font size. */
export function createSetNodeLabelTextCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  text: string,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelTextCommand");
  const trimmed = text.trim();
  const newLabel: DiagramLabel = { ...node.label, text: trimmed };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Merge text commit preserving offset and font size (connectors ignore alignment). */
export function createSetConnectorLabelTextCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  text: string,
): SetLabelCommand {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelTextCommand");
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, undefined);
  }
  const docDefaults = effectiveDiagramDefaults(store.getDocument());
  const newLabel: DiagramLabel = {
    ...connector.label,
    text: trimmed,
    fontSize: connector.label?.fontSize ?? docDefaults.labelFontSize,
    fontFamily: connector.label?.fontFamily ?? docDefaults.labelFontFamily,
    fontWeight: connector.label?.fontWeight ?? docDefaults.labelFontWeight,
    color: connector.label?.color ?? docDefaults.labelColor,
  };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Font-size-only update for a node label. */
export function createSetNodeLabelFontSizeCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  fontSize: number,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelFontSizeCommand");
  const newLabel: DiagramLabel = { ...node.label, fontSize };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Font-size-only update for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelFontSizeCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  fontSize: number,
): SetLabelCommand {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelFontSizeCommand");
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, fontSize };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Font-family-only update for a node label. */
export function createSetNodeLabelFontFamilyCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  fontFamily: string,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelFontFamilyCommand");
  const newLabel: DiagramLabel = { ...node.label, fontFamily };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Font-family-only update for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelFontFamilyCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  fontFamily: string,
): SetLabelCommand {
  const connector = requireConnector(
    store,
    connectorId,
    "createSetConnectorLabelFontFamilyCommand",
  );
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, fontFamily };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Font-weight-only update for a node label. */
export function createSetNodeLabelFontWeightCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  fontWeight: number,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelFontWeightCommand");
  const newLabel: DiagramLabel = { ...node.label, fontWeight };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Font-weight-only update for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelFontWeightCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  fontWeight: number,
): SetLabelCommand {
  const connector = requireConnector(
    store,
    connectorId,
    "createSetConnectorLabelFontWeightCommand",
  );
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, fontWeight };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Vertical optical nudge for a node label. */
export function createSetNodeLabelVerticalAdjustCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  verticalAdjust: number,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelVerticalAdjustCommand");
  const newLabel: DiagramLabel = { ...node.label, verticalAdjust };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Vertical optical nudge for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelVerticalAdjustCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  verticalAdjust: number,
): SetLabelCommand {
  const connector = requireConnector(
    store,
    connectorId,
    "createSetConnectorLabelVerticalAdjustCommand",
  );
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, verticalAdjust };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Color-only update for a node label. */
export function createSetNodeLabelColorCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  color: string,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelColorCommand");
  const newLabel: DiagramLabel = { ...node.label, color };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Color-only update for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelColorCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  color: string,
): SetLabelCommand {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelColorCommand");
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, color };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Opacity-only update for a node label. */
export function createSetNodeLabelOpacityCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  opacity: number,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelOpacityCommand");
  const newLabel: DiagramLabel = { ...node.label, opacity };
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

/** Opacity-only update for a connector label (creates an empty label stub when needed). */
export function createSetConnectorLabelOpacityCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  opacity: number,
): SetLabelCommand {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelOpacityCommand");
  const base = connector.label ?? { text: "" };
  const newLabel: DiagramLabel = { ...base, opacity };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Merge offset commit preserving text. Returns `null` when label text is empty. */
export function createSetConnectorLabelOffsetCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  offset: Point,
): SetLabelCommand | null {
  const connector = requireConnector(store, connectorId, "createSetConnectorLabelOffsetCommand");
  const baseText = connector.label?.text ?? "";
  if (baseText.length === 0) return null;
  const newLabel: DiagramLabel = {
    ...connector.label,
    text: baseText,
    offset,
  };
  return new SetLabelCommand({ kind: "connector", id: connectorId }, connector.label, newLabel);
}

/** Alignment-only update; works with empty label text so placement can be chosen before typing. */
export function createSetNodeLabelAlignmentCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  align: LabelHorizontalAlign,
  verticalAlign: LabelVerticalAlign,
  registry?: NodeRegistry,
): SetLabelCommand {
  const node = requireNode(store, nodeId, "createSetNodeLabelAlignmentCommand");
  const newLabel = coerceLockedLabelAlignment(
    node,
    {
      ...node.label,
      text: node.label.text,
      align,
      verticalAlign,
    },
    registry,
  );
  return new SetLabelCommand({ kind: "node", id: nodeId }, node.label, newLabel);
}

export function createAddConnectorCommand(connector: ConnectorRecord): AddConnectorCommand {
  return new AddConnectorCommand(connector);
}

export function createRemoveConnectorCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
): RemoveConnectorCommand {
  const connector = requireConnector(store, connectorId, "createRemoveConnectorCommand");
  return new RemoveConnectorCommand(connector);
}

export function createUpdateConnectorEndpointCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  role: "source" | "target",
  newEndpoint: EndpointRef,
): UpdateConnectorEndpointCommand | null {
  const connector = requireConnector(store, connectorId, "createUpdateConnectorEndpointCommand");
  const previousEndpoint = role === "source" ? connector.source : connector.target;
  if (endpointRefsEqual(previousEndpoint, newEndpoint)) return null;
  const lockedNodeId = endpointNodeId(newEndpoint);
  if (
    lockedNodeId !== undefined &&
    isLeafInsideLockedUnit(store.getDocument(), {
      kind: "node",
      id: lockedNodeId,
    })
  ) {
    return null;
  }
  return new UpdateConnectorEndpointCommand(
    connectorId,
    role,
    previousEndpoint,
    newEndpoint,
  );
}

export function createUpdateConnectorRoutingCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  newRouting: ConnectorRouting,
  newWaypoints: readonly Point[],
): UpdateConnectorRoutingCommand {
  const connector = requireConnector(store, connectorId, "createUpdateConnectorRoutingCommand");
  return new UpdateConnectorRoutingCommand(
    connectorId,
    connector.routing,
    connector.waypoints,
    newRouting,
    newWaypoints,
  );
}

export function createUpdateConnectorArrowsCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  newArrowStart: ArrowHeadKind | undefined,
  newArrowEnd: ArrowHeadKind | undefined,
): UpdateConnectorArrowsCommand {
  const connector = requireConnector(store, connectorId, "createUpdateConnectorArrowsCommand");
  return new UpdateConnectorArrowsCommand(
    connectorId,
    connector.arrowStart,
    connector.arrowEnd,
    newArrowStart,
    newArrowEnd,
  );
}

export function createAddWaypointCommand(
  connectorId: ConnectorId,
  index: number,
  point: Point,
  priorWaypointCount?: number,
): AddWaypointCommand {
  return new AddWaypointCommand(connectorId, index, point, priorWaypointCount);
}

export function createMoveWaypointCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  index: number,
  newPoint: Point,
): MoveWaypointCommand {
  const connector = requireConnector(store, connectorId, "createMoveWaypointCommand");
  const previousPoint = waypointAt(connector.waypoints, index, "createMoveWaypointCommand");
  return new MoveWaypointCommand(connectorId, index, previousPoint, newPoint);
}

export function createRemoveWaypointCommand(
  store: IDocumentStore,
  connectorId: ConnectorId,
  index: number,
): RemoveWaypointCommand {
  const connector = requireConnector(store, connectorId, "createRemoveWaypointCommand");
  const removedPoint = waypointAt(connector.waypoints, index, "createRemoveWaypointCommand");
  return new RemoveWaypointCommand(connectorId, index, removedPoint);
}
