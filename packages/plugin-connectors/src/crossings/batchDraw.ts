/**
 * Batch crossing prepare + canvas/SVG stroke opcode applicators.
 *
 * v1: document-wide mode only. Decorations are draw-only (never persisted).
 */

import type {
  ConnectorCrossingPathInput,
  ConnectorId,
  ConnectorStrokeOpcode,
  DecoratedConnectorStroke,
  DiagramDocument,
  PathGeometry,
  PrepareConnectorCrossingsFn,
} from "@drwr/core";
import { effectiveConnectorCrossing } from "@drwr/core";

import { jumpRadius } from "./config";
import {
  decorateConnectorStroke,
  type CrossingOnPath,
  type DecoratedStroke,
} from "./decorate";
import { detectProperCrossings, type CrossingEvent } from "./detect";

export interface PreparedConnectorDraw {
  readonly connectorId: ConnectorId;
  readonly path: PathGeometry;
  readonly decoratedStroke: DecoratedStroke | null;
}

function crossingsOnPath(
  connectorId: ConnectorId,
  events: readonly CrossingEvent[],
): CrossingOnPath[] {
  const out: CrossingOnPath[] = [];
  for (const event of events) {
    if (event.lowerId === connectorId) {
      out.push({ s: event.lowerS, role: "lower" });
    }
    if (event.upperId === connectorId) {
      out.push({ s: event.upperS, role: "upper" });
    }
  }
  return out;
}

function maxStrokeWidth(
  paths: ReadonlyMap<ConnectorId, ConnectorCrossingPathInput>,
): number {
  let max = 1;
  for (const input of paths.values()) {
    if (input.strokeWidth > max) max = input.strokeWidth;
  }
  return max;
}

/**
 * Detect proper crossings and decorate strokes for the document mode.
 * Omits connectors with no decoration from the returned map.
 *
 * Upper/lower follow paint order: lower `zIndex` is underneath; higher `zIndex`
 * is on top and receives the jump bridge (gap still clears the underpass). Equal
 * z ties break by document insertion index.
 */
export const prepareConnectorCrossings: PrepareConnectorCrossingsFn = (
  document,
  paths,
) => {
  const mode = effectiveConnectorCrossing(document);
  const result = new Map<ConnectorId, DecoratedConnectorStroke>();
  if (mode === "none" || paths.size === 0) return result;

  // Sort into ascending draw order so detect's array order matches paint order.
  const samples = [...paths.entries()]
    .map(([id, input]) => ({
      id,
      points: input.points,
      zIndex: input.zIndex,
      documentIndex: input.documentIndex,
    }))
    .sort(
      (a, b) =>
        a.zIndex - b.zIndex || a.documentIndex - b.documentIndex,
    )
    .map(({ id, points }) => ({ id, points }));

  const events = detectProperCrossings(samples, {
    vertexExclusion: jumpRadius(maxStrokeWidth(paths)),
  });
  if (events.length === 0) return result;

  for (const [id, input] of paths) {
    const onPath = crossingsOnPath(id, events);
    if (onPath.length === 0) continue;
    const decorated = decorateConnectorStroke(
      input.points,
      onPath,
      mode,
      input.strokeWidth,
    );
    if (decorated !== null) {
      result.set(id, decorated);
    }
  }
  return result;
};

/**
 * Prepare draw data for every connector path in `paths` (document array order
 * for detection; map iteration order for results is insertion order of `paths`).
 */
export function prepareConnectorDrawPass(
  document: Pick<DiagramDocument, "defaults">,
  paths: ReadonlyMap<
    ConnectorId,
    { readonly path: PathGeometry; readonly strokeWidth: number }
  >,
): readonly PreparedConnectorDraw[] {
  const crossingInputs = new Map<ConnectorId, ConnectorCrossingPathInput>();
  for (const [id, entry] of paths) {
    crossingInputs.set(id, {
      points: entry.path.points,
      strokeWidth: entry.strokeWidth,
      zIndex: 0,
      documentIndex: crossingInputs.size,
    });
  }
  const decorations = prepareConnectorCrossings(document, crossingInputs);
  const prepared: PreparedConnectorDraw[] = [];
  for (const [id, entry] of paths) {
    prepared.push({
      connectorId: id,
      path: entry.path,
      decoratedStroke: decorations.get(id) ?? null,
    });
  }
  return prepared;
}

/** Trace decorated opcodes into an open canvas path (caller styles + strokes). */
export function applyDecoratedStrokeCanvas(
  ctx: CanvasRenderingContext2D,
  opcodes: readonly ConnectorStrokeOpcode[],
): void {
  for (const op of opcodes) {
    if (op.op === "move") {
      ctx.moveTo(op.p.x, op.p.y);
      continue;
    }
    if (op.op === "line") {
      ctx.lineTo(op.p.x, op.p.y);
      continue;
    }
    ctx.arc(op.center.x, op.center.y, op.radius, op.startAngle, op.endAngle, op.anticlockwise);
  }
}

function arcDelta(
  startAngle: number,
  endAngle: number,
  anticlockwise: boolean,
): number {
  let delta = endAngle - startAngle;
  if (anticlockwise) {
    while (delta <= 0) delta += 2 * Math.PI;
    while (delta > 2 * Math.PI) delta -= 2 * Math.PI;
  } else {
    while (delta >= 0) delta -= 2 * Math.PI;
    while (delta < -2 * Math.PI) delta += 2 * Math.PI;
  }
  return delta;
}

/** Convert opcodes to an SVG path `d` string (supports gap multi-subpath moves). */
export function decoratedStrokeToSvgPath(opcodes: readonly ConnectorStrokeOpcode[]): string {
  const parts: string[] = [];
  for (const op of opcodes) {
    if (op.op === "move") {
      parts.push(`M ${op.p.x} ${op.p.y}`);
      continue;
    }
    if (op.op === "line") {
      parts.push(`L ${op.p.x} ${op.p.y}`);
      continue;
    }
    const endX = op.center.x + op.radius * Math.cos(op.endAngle);
    const endY = op.center.y + op.radius * Math.sin(op.endAngle);
    const delta = arcDelta(op.startAngle, op.endAngle, op.anticlockwise);
    const largeArc = Math.abs(delta) > Math.PI ? 1 : 0;
    // SVG sweep=0 is CCW (matches canvas anticlockwise:true); sweep=1 is CW.
    const sweep = op.anticlockwise ? 0 : 1;
    parts.push(
      `A ${op.radius} ${op.radius} 0 ${largeArc} ${sweep} ${endX} ${endY}`,
    );
  }
  return parts.join(" ");
}
