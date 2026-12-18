/**
 * Shared Document_Store / document read helpers for command apply/revert/reduce.
 *
 * Commands capture minimal inverse state and read the current record when they
 * need to compute a merged patch (style) or manipulate an array (waypoints).
 */

import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  NodeId,
  NodeRecord,
  Point,
} from "../types";

export function requireNodeInDoc(
  doc: DiagramDocument,
  id: NodeId,
  operation: string,
): NodeRecord {
  const node = doc.nodes.find((candidate) => candidate.id === id);
  if (node === undefined) {
    throw new Error(`${operation} failed: no node with id '${id}' exists in the document`);
  }
  return node;
}

export function requireConnectorInDoc(
  doc: DiagramDocument,
  id: ConnectorId,
  operation: string,
): ConnectorRecord {
  const connector = doc.connectors.find((candidate) => candidate.id === id);
  if (connector === undefined) {
    throw new Error(`${operation} failed: no connector with id '${id}' exists in the document`);
  }
  return connector;
}

export function requireNode(store: IDocumentStore, id: NodeId, operation: string): NodeRecord {
  return requireNodeInDoc(store.getDocument(), id, operation);
}

export function requireConnector(
  store: IDocumentStore,
  id: ConnectorId,
  operation: string,
): ConnectorRecord {
  return requireConnectorInDoc(store.getDocument(), id, operation);
}

/** Return a new waypoint array with `point` inserted at `index`. */
export function insertWaypoint(
  waypoints: readonly Point[],
  index: number,
  point: Point,
): readonly Point[] {
  if (index < 0 || index > waypoints.length) {
    throw new Error(
      `insertWaypoint failed: index ${index} is out of range for ${waypoints.length} waypoint(s)`,
    );
  }
  return [...waypoints.slice(0, index), point, ...waypoints.slice(index)];
}

/** Return a new waypoint array with the entry at `index` removed. */
export function removeWaypoint(waypoints: readonly Point[], index: number): readonly Point[] {
  requireWaypointIndex(waypoints, index, "removeWaypoint");
  return [...waypoints.slice(0, index), ...waypoints.slice(index + 1)];
}

/** Return a new waypoint array with the entry at `index` replaced by `point`. */
export function replaceWaypoint(
  waypoints: readonly Point[],
  index: number,
  point: Point,
): readonly Point[] {
  requireWaypointIndex(waypoints, index, "replaceWaypoint");
  return waypoints.map((existing, i) => (i === index ? point : existing));
}

export function waypointAt(waypoints: readonly Point[], index: number, operation: string): Point {
  requireWaypointIndex(waypoints, index, operation);
  return waypoints[index] as Point;
}

function requireWaypointIndex(waypoints: readonly Point[], index: number, operation: string): void {
  if (index < 0 || index >= waypoints.length) {
    throw new Error(
      `${operation} failed: index ${index} is out of range for ${waypoints.length} waypoint(s)`,
    );
  }
}
