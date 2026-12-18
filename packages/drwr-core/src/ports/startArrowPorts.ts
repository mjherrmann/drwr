/**
 * Idle start-arrow affordance selection.
 *
 * Rectilinear / curve silhouettes use the four named cardinals. Polygon
 * silhouettes place arrows on outline-edge midpoints (`p:o{i}:0.5`), capped at
 * {@link MAX_START_ARROW_EDGE_COUNT}; more edges → four evenly spaced edges
 * (divide the ring into quarters).
 */

import {
  encodeOutlineEdgePortId,
  isOutlineEdgePortId,
  parseOutlineEdgePortId,
} from "./parametricPortId";

/** Named AABB / curve ports that draw idle start arrows. */
export const CARDINAL_START_ARROW_PORT_IDS: ReadonlySet<string> = new Set([
  "north",
  "east",
  "south",
  "west",
  "N",
  "E",
  "S",
  "W",
]);

/**
 * Max polygon edges that each get a midpoint start arrow. Beyond this, the
 * silhouette is divided into four arrow edges.
 */
export const MAX_START_ARROW_EDGE_COUNT = 6;

const MID_T_EPS = 1e-9;

/** Outline edge indices that receive idle start arrows for a polygon ring. */
export function startArrowOutlineEdgeIndices(edgeCount: number): readonly number[] {
  if (!(edgeCount > 0)) return [];
  if (edgeCount <= MAX_START_ARROW_EDGE_COUNT) {
    return Array.from({ length: edgeCount }, (_, i) => i);
  }
  return [0, 1, 2, 3].map((i) => Math.floor((i * edgeCount) / 4) % edgeCount);
}

/** True when `portId` is an outline-edge midpoint (`p:o{i}:0.5`). */
export function isOutlineEdgeMidpointPortId(portId: string): boolean {
  if (!isOutlineEdgePortId(portId)) return false;
  try {
    const { t } = parseOutlineEdgePortId(portId);
    return Math.abs(t - 0.5) <= MID_T_EPS;
  } catch {
    return false;
  }
}

/**
 * Infer closed-ring edge count from outline-edge offer ids (`p:o…`).
 * Returns `null` when the offer has no outline-edge ports (AABB / sample-set).
 */
export function outlineEdgeCountFromOffer(
  ports: readonly { readonly id: string }[],
): number | null {
  let maxIndex = -1;
  for (const port of ports) {
    if (!isOutlineEdgePortId(port.id)) continue;
    try {
      const { edgeIndex } = parseOutlineEdgePortId(port.id);
      if (edgeIndex > maxIndex) maxIndex = edgeIndex;
    } catch {
      // Ignore malformed ids — offer builders never emit them.
    }
  }
  return maxIndex >= 0 ? maxIndex + 1 : null;
}

/**
 * Whether an offer port draws an idle start arrow.
 *
 * @param outlineEdgeCount — polygon ring length when the offer uses `p:o…`
 *   ports; `null` for AABB / equal-chord sample-set shapes (cardinals only).
 */
export function isStartArrowPortId(
  portId: string | undefined,
  outlineEdgeCount: number | null,
): boolean {
  if (portId === undefined) return false;

  if (outlineEdgeCount === null || outlineEdgeCount < 3) {
    return CARDINAL_START_ARROW_PORT_IDS.has(portId);
  }

  if (!isOutlineEdgeMidpointPortId(portId)) return false;
  const { edgeIndex } = parseOutlineEdgePortId(portId);
  return startArrowOutlineEdgeIndices(outlineEdgeCount).includes(edgeIndex);
}

/** Port ids that should render as idle start arrows for an offer set. */
export function startArrowPortIdsFromOffer(
  ports: readonly { readonly id: string }[],
): ReadonlySet<string> {
  const edgeCount = outlineEdgeCountFromOffer(ports);
  if (edgeCount === null || edgeCount < 3) {
    return CARDINAL_START_ARROW_PORT_IDS;
  }
  return new Set(
    startArrowOutlineEdgeIndices(edgeCount).map((i) => encodeOutlineEdgePortId(i, 0.5)),
  );
}
