/**
 * Resolve a pointer world position to a line/connector endpoint:
 * port magnet first, otherwise a free point (optionally grid-snapped).
 */

import { findNearestPort, portMagnetRadiusWorld } from "../viewport/portHitTest";
import type { INodeIndex } from "../index/NodeIndex";
import type { ISpatialIndex } from "../index/SpatialIndex";
import type { NodeRegistry } from "../plugins";
import type { DiagramDocument, EndpointRef, Point } from "../types";
import { endpointRefsEqual, freeEndpoint } from "./endpoints";
import { snapPoint } from "./grid";

export type ResolvePointerLineEndpointArgs = {
  readonly document: DiagramDocument;
  readonly nodeRegistry: NodeRegistry;
  readonly world: Point;
  readonly zoom: number;
  readonly snapEnabled: boolean;
  readonly effectiveGridUnit: number;
  readonly excludeEndpoints?: readonly EndpointRef[];
  /** When provided, uses R-tree nearest-neighbor query instead of full-node scan. */
  readonly spatialIndex?: ISpatialIndex;
  /** O(1) node lookup by id — avoids linear scan when spatialIndex is used. */
  readonly nodeIndex?: INodeIndex;
};

export type ResolvedLineEndpoint = {
  readonly endpoint: EndpointRef;
  readonly position: Point;
};

function isExcluded(
  endpoint: EndpointRef,
  excludeEndpoints: readonly EndpointRef[] | undefined,
): boolean {
  if (excludeEndpoints === undefined || excludeEndpoints.length === 0) return false;
  return excludeEndpoints.some((excluded) => endpointRefsEqual(excluded, endpoint));
}

/**
 * Port magnet wins when within radius; otherwise free (grid-snapped when enabled).
 */
export function resolvePointerLineEndpoint(
  args: ResolvePointerLineEndpointArgs,
): ResolvedLineEndpoint {
  const magnet = portMagnetRadiusWorld(args.zoom);
  const hit = findNearestPort(
    args.document,
    args.nodeRegistry,
    args.world,
    magnet,
    args.effectiveGridUnit,
    args.spatialIndex !== undefined
      ? { spatialIndex: args.spatialIndex, ...(args.nodeIndex !== undefined ? { nodeIndex: args.nodeIndex } : {}) }
      : undefined,
  );
  if (hit !== null && !isExcluded(hit.endpoint, args.excludeEndpoints)) {
    return { endpoint: hit.endpoint, position: hit.position };
  }

  const position = args.snapEnabled
    ? snapPoint(args.world, args.effectiveGridUnit)
    : { x: args.world.x, y: args.world.y };
  return { endpoint: freeEndpoint(position), position };
}
