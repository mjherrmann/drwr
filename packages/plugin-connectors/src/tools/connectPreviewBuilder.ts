/**
 * Builds {@link ConnectPreviewState} for create and reconnect drags with routed
 * connector path metadata for the connect overlay.
 *
 * While the pointer is not on an eligible port claim, the preview uses straight
 * routing so the rubber-band follows the cursor without bezier overshoot past
 * the pointer (port-normal handles would otherwise leave the source outward
 * and loop back). When a port is claimed, session/connector routing applies.
 */

import {
  freeEndpoint,
  type ArrowHeadKind,
  type ConnectPreviewState,
  type ConnectorAuthoringDefaults,
  type ConnectorId,
  type ConnectorRecord,
  type ConnectorRouting,
  type ConnectorStyle,
  type EndpointRef,
  type Point,
} from "@drwr/core";

import { resolveDefaultConnectorStyle } from "../config";
import type { EndpointRole } from "./endpointGeometry";

function draggingPreview(
  base: Pick<
    ConnectPreviewState,
    | "source"
    | "sourcePosition"
    | "pointerWorld"
    | "nearestTarget"
    | "previewKind"
    | "excludeEndpoints"
    | "routing"
    | "waypoints"
    | "style"
    | "connectorSource"
    | "connectorTarget"
    | "previewSourcePoint"
    | "previewTargetPoint"
  > & {
    readonly arrowStart?: ArrowHeadKind;
    readonly arrowEnd?: ArrowHeadKind;
    readonly reconnectConnectorId?: ConnectorId;
  },
): ConnectPreviewState {
  return { phase: "dragging", ...base };
}

/** Straight rubber-band while following the pointer; full routing once a port is claimed. */
function previewRoutingWhileFollowingPointer(
  nearestTarget: ConnectPreviewState["nearestTarget"],
  committedRouting: ConnectorRouting,
  committedWaypoints: readonly Point[],
): { readonly routing: ConnectorRouting; readonly waypoints: readonly Point[] } {
  if (nearestTarget !== null) {
    return { routing: committedRouting, waypoints: committedWaypoints };
  }
  return { routing: "straight", waypoints: [] };
}

export function buildCreateConnectPreview(options: {
  readonly source: EndpointRef;
  readonly sourcePosition: Point;
  readonly pointerWorld: Point;
  readonly nearestTarget: ConnectPreviewState["nearestTarget"];
  readonly defaults: ConnectorAuthoringDefaults;
  readonly strokeWidth: number;
}): ConnectPreviewState {
  const { source, sourcePosition, pointerWorld, nearestTarget, defaults, strokeWidth } = options;
  const targetPoint = nearestTarget?.position ?? pointerWorld;
  const style: ConnectorStyle = { ...resolveDefaultConnectorStyle(), strokeWidth };
  const { routing, waypoints } = previewRoutingWhileFollowingPointer(
    nearestTarget,
    defaults.routing,
    [],
  );

  return draggingPreview({
    source,
    sourcePosition,
    pointerWorld,
    nearestTarget,
    previewKind: "create",
    excludeEndpoints: [source],
    routing,
    waypoints,
    style,
    arrowStart: defaults.arrowStart ?? "none",
    arrowEnd: defaults.arrowEnd,
    connectorSource: source,
    connectorTarget: nearestTarget?.endpoint ?? source,
    previewSourcePoint: sourcePosition,
    previewTargetPoint: targetPoint,
  });
}

export function buildReconnectConnectPreview(options: {
  readonly connector: ConnectorRecord;
  readonly connectorId: ConnectorId;
  readonly role: EndpointRole;
  readonly draggedEndpoint: EndpointRef;
  readonly draggedPosition: Point;
  readonly oppositeEndpoint: EndpointRef;
  readonly oppositePosition: Point;
  readonly pointerWorld: Point;
  readonly nearestTarget: ConnectPreviewState["nearestTarget"];
}): ConnectPreviewState {
  const {
    connector,
    connectorId,
    role,
    draggedEndpoint,
    draggedPosition,
    oppositeEndpoint,
    oppositePosition,
    pointerWorld,
    nearestTarget,
  } = options;

  const draggedPoint = nearestTarget?.position ?? pointerWorld;
  // Port magnet wins; otherwise treat the (caller-snapped) pointer as a free end
  // so detach / free-move previews match LineTool grid snap.
  const draggedRef = nearestTarget?.endpoint ?? freeEndpoint(pointerWorld);
  const connectorSource = role === "source" ? draggedRef : oppositeEndpoint;
  const connectorTarget = role === "source" ? oppositeEndpoint : draggedRef;
  const previewSourcePoint = role === "source" ? draggedPoint : oppositePosition;
  const previewTargetPoint = role === "source" ? oppositePosition : draggedPoint;
  const { routing, waypoints } = previewRoutingWhileFollowingPointer(
    nearestTarget,
    connector.routing,
    connector.waypoints,
  );

  return draggingPreview({
    source: draggedEndpoint,
    sourcePosition: draggedPosition,
    pointerWorld,
    nearestTarget,
    previewKind: "reconnect",
    excludeEndpoints: [draggedEndpoint, oppositeEndpoint],
    reconnectConnectorId: connectorId,
    routing,
    waypoints,
    style: connector.style,
    connectorSource,
    connectorTarget,
    previewSourcePoint,
    previewTargetPoint,
    ...(connector.arrowStart !== undefined ? { arrowStart: connector.arrowStart } : {}),
    ...(connector.arrowEnd !== undefined ? { arrowEnd: connector.arrowEnd } : {}),
  });
}
