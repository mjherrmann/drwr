/**
 * Connector label handle position and hit-testing (world space).
 */

import { labelAtPathMidpoint, pointsEqual, type ConnectorRecord, type Point } from "@drwr/core";

/** World-unit hit radius for the connector label offset handle. */
export const CONNECTOR_LABEL_HANDLE_RADIUS = 6;

/** World position of the label offset handle (path midpoint + offset). */
export function connectorLabelWorldPosition(
  connector: ConnectorRecord,
  pathPoints: readonly Point[],
): Point | null {
  const text = connector.label?.text ?? "";
  if (text.length === 0) return null;
  const midpoint = labelAtPathMidpoint(pathPoints);
  if (midpoint === null) return null;
  const offset = connector.label?.offset ?? { x: 0, y: 0 };
  return { x: midpoint.x + offset.x, y: midpoint.y + offset.y };
}

export function hitConnectorLabelHandle(
  world: Point,
  handle: Point,
  radius = CONNECTOR_LABEL_HANDLE_RADIUS,
): boolean {
  return Math.hypot(world.x - handle.x, world.y - handle.y) <= radius;
}

export function offsetsEqual(a: Point, b: Point): boolean {
  return pointsEqual(a, b);
}
