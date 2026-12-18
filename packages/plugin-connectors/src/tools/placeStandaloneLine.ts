/**
 * Default palette placement for Standalone_Line — diagonal across one major grid cell.
 */

import {
  MAJOR_GRID_INTERVAL,
  freeEndpoint,
  nextDocumentZIndex,
  type ConnectorAuthoringDefaults,
  type ConnectorId,
  type ConnectorRecord,
  type DiagramDocument,
  type FreeEndpointRef,
  type Point,
} from "@drwr/core";

import { resolveDefaultConnectorStyle } from "../config";
import { DEFAULT_CONNECTOR_TYPE_ID } from "../connectorType";

/** World length of one major grid cell for the given minor unit. */
export function standaloneLineMajorSpan(gridUnit: number): number {
  return MAJOR_GRID_INTERVAL * Math.max(0, gridUnit);
}

/**
 * Free endpoints for a diagonal from bottom-left to top-right of a square
 * whose top-left is `origin` and side length is `span` (matches palette icon).
 */
export function diagonalLineEndpointsFromOrigin(
  origin: Point,
  span: number,
): { readonly source: FreeEndpointRef; readonly target: FreeEndpointRef } {
  return {
    source: freeEndpoint({ x: origin.x, y: origin.y + span }),
    target: freeEndpoint({ x: origin.x + span, y: origin.y }),
  };
}

export interface BuildPaletteStandaloneLineArgs {
  readonly id: ConnectorId;
  readonly origin: Point;
  readonly gridUnit: number;
  readonly document: DiagramDocument;
  readonly defaults: ConnectorAuthoringDefaults;
}

/** Build a free–free connector sized to one major cell at `origin` (top-left). */
export function buildPaletteStandaloneLine(
  args: BuildPaletteStandaloneLineArgs,
): ConnectorRecord {
  const span = standaloneLineMajorSpan(args.gridUnit);
  const ends = diagonalLineEndpointsFromOrigin(args.origin, span);
  return {
    id: args.id,
    type: DEFAULT_CONNECTOR_TYPE_ID,
    source: ends.source,
    target: ends.target,
    routing: args.defaults.routing,
    waypoints: [],
    zIndex: nextDocumentZIndex(args.document),
    style: resolveDefaultConnectorStyle(),
    arrowStart: args.defaults.arrowStart ?? "none",
    arrowEnd: args.defaults.arrowEnd,
  };
}
