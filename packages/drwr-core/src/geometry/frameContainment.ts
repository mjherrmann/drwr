/**
 * Spatial Frame_Contents helpers.
 *
 * Membership is center-in-AABB only (no parentId / Selection_Group). Used by
 * Frame_Move when a sole frame is dragged. The frame region is the visual AABB
 * after scale/rotation (transformed corners), not raw Base_Bounds — resize
 * updates scale while keeping template width/height fixed.
 */

import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  EndpointRef,
  NodeId,
  NodeRecord,
  Point,
  Rect,
} from "../types";

import { freeEndpoint, isFreeEndpoint } from "./endpoints";
import { boundingBoxOfPoints, pointInRect } from "./rect";
import { rectCenter } from "./rotation";
import { getTransformedCorners } from "./transform";

/** AABB center of node bounds (`bounds.x + width/2`, `bounds.y + height/2`). */
export function nodeAabbCenter(bounds: Rect): Point {
  return rectCenter(bounds);
}

/** Inclusive point-in-AABB (edges count as inside). */
export function pointInRectInclusive(point: Point, rect: Rect): boolean {
  return pointInRect(point, rect);
}

/** Visual AABB of a frame (Base_Bounds after scale/rotation). */
export function frameVisualAabb(frame: NodeRecord): Rect {
  return boundingBoxOfPoints(getTransformedCorners(frame));
}

/**
 * Nodes other than `frameId` whose AABB center lies in the frame's visual bounds.
 * Each id at most once; nested frames are ordinary members.
 */
export function resolveFrameContents(
  document: DiagramDocument,
  frameId: NodeId,
): readonly NodeId[] {
  const frame = document.nodes.find((node) => node.id === frameId);
  if (frame === undefined) {
    return [];
  }
  const frameBounds = frameVisualAabb(frame);
  const contents: NodeId[] = [];
  for (const node of document.nodes) {
    if (node.id === frameId) continue;
    if (pointInRectInclusive(nodeAabbCenter(node.bounds), frameBounds)) {
      contents.push(node.id);
    }
  }
  return contents;
}

function endpointOwnedByFrameContents(
  endpoint: EndpointRef,
  contentIds: ReadonlySet<NodeId>,
  frameBounds: Rect,
): boolean {
  if (endpoint.kind === "port") {
    return contentIds.has(endpoint.nodeId);
  }
  return pointInRectInclusive(endpoint.position, frameBounds);
}

/**
 * Connectors wholly owned by Frame_Contents: both ends are either ports on
 * content nodes or free points inside the frame's visual AABB.
 */
export function resolveFrameContentConnectors(
  document: DiagramDocument,
  frameId: NodeId,
  contentIds: readonly NodeId[],
): readonly ConnectorId[] {
  const frame = document.nodes.find((node) => node.id === frameId);
  if (frame === undefined || contentIds.length === 0) {
    return [];
  }
  const contentSet = new Set(contentIds);
  const frameBounds = frameVisualAabb(frame);
  const ids: ConnectorId[] = [];
  for (const connector of document.connectors) {
    if (
      endpointOwnedByFrameContents(connector.source, contentSet, frameBounds) &&
      endpointOwnedByFrameContents(connector.target, contentSet, frameBounds)
    ) {
      ids.push(connector.id);
    }
  }
  return ids;
}

/** True when a connector has free ends or waypoints that must translate with a move. */
export function connectorHasTranslateableGeometry(connector: ConnectorRecord): boolean {
  return (
    connector.waypoints.length > 0 ||
    isFreeEndpoint(connector.source) ||
    isFreeEndpoint(connector.target)
  );
}

function offsetPoint(point: Point, dx: number, dy: number): Point {
  return { x: point.x + dx, y: point.y + dy };
}

/** Translate free endpoints and waypoints; port ends are unchanged. */
export function translateConnectorGeometry(
  connector: Pick<ConnectorRecord, "source" | "target" | "waypoints">,
  dx: number,
  dy: number,
): Pick<ConnectorRecord, "source" | "target" | "waypoints"> {
  const source = isFreeEndpoint(connector.source)
    ? freeEndpoint(offsetPoint(connector.source.position, dx, dy))
    : connector.source;
  const target = isFreeEndpoint(connector.target)
    ? freeEndpoint(offsetPoint(connector.target.position, dx, dy))
    : connector.target;
  const waypoints = connector.waypoints.map((point) => offsetPoint(point, dx, dy));
  return { source, target, waypoints };
}
