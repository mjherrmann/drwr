/**
 * Compound flip command — mirrors selected nodes and connectors about the
 * selection AABB center axis in one undoable history entry.
 */

import type { EventBatch, SyncEvent } from "../events/eventBatch";
import {
  connectorEndpointChanged,
  connectorRoutingChanged,
  eventBatch,
  nodeMoved,
  nodeRotated,
} from "../events/eventPatches";
import { endpointRefsEqual, pointsEqual } from "../geometry";
import { computeFlipMoves, type FlipAxis, type FlipNodeEntry } from "../geometry/flip";
import type { SelectionState } from "../engine/types";
import { resolveSelectedNodes } from "../selection/selectionUtils";
import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  Point,
} from "../types";
import { BaseCommand } from "./ExecutionCommand";
import type { ConnectorMoveEntry } from "./MoveNodesCommand";

function waypointArraysEqual(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((point, i) => pointsEqual(point, b[i]!));
}

function requireConnector(
  doc: DiagramDocument,
  id: ConnectorId,
  operation: string,
): ConnectorRecord {
  const connector = doc.connectors.find((c) => c.id === id);
  if (connector === undefined) {
    throw new Error(`${operation} failed: no connector with id '${id}'`);
  }
  return connector;
}

export class FlipSelectionCommand extends BaseCommand<"flipSelection"> {
  readonly kind = "flipSelection" as const;

  constructor(
    readonly axis: FlipAxis,
    readonly nodeEntries: readonly FlipNodeEntry[],
    readonly connectorEntries: readonly ConnectorMoveEntry[],
    readonly label: string = "Flip selection",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const patches: SyncEvent[] = [];

    for (const entry of this.nodeEntries) {
      patches.push(nodeMoved(entry.nodeId, entry.previousBounds, entry.nextBounds));
      patches.push(nodeRotated(entry.nodeId, entry.previousRotation, entry.nextRotation));
    }

    for (const entry of this.connectorEntries) {
      const connector = requireConnector(doc, entry.connectorId, "FlipSelectionCommand.reduce");
      let working = connector;

      if (!endpointRefsEqual(entry.previousSource, entry.nextSource)) {
        working = { ...working, source: entry.nextSource };
        patches.push(
          connectorEndpointChanged(working, "source", entry.previousSource, entry.nextSource),
        );
      }

      if (!endpointRefsEqual(entry.previousTarget, entry.nextTarget)) {
        working = { ...working, target: entry.nextTarget };
        patches.push(
          connectorEndpointChanged(working, "target", entry.previousTarget, entry.nextTarget),
        );
      }

      if (!waypointArraysEqual(entry.previousWaypoints, entry.nextWaypoints)) {
        working = { ...working, waypoints: entry.nextWaypoints };
        patches.push(connectorRoutingChanged(working, connector.routing, connector.routing));
      }
    }

    return eventBatch(patches);
  }

  isNoOp(): boolean {
    return this.nodeEntries.length === 0 && this.connectorEntries.length === 0;
  }
}

export function createFlipSelectionCommand(
  store: IDocumentStore,
  selection: SelectionState,
  axis: FlipAxis,
): FlipSelectionCommand {
  const doc = store.getDocument();

  const nodes = resolveSelectedNodes(selection, doc.nodes);
  const selectedNodeIds = new Set(selection.nodeIds);

  // Collect all connectors that are either explicitly selected OR attach to
  // a selected node — port ids must be mirrored when nodes flip.
  const seen = new Set<string>();
  const connectors: ConnectorRecord[] = [];
  for (const c of doc.connectors) {
    if (seen.has(c.id)) continue;
    const explicitlySelected = selection.connectorIds.includes(c.id);
    const attachesToSelected =
      (c.source.kind === "port" && selectedNodeIds.has(c.source.nodeId)) ||
      (c.target.kind === "port" && selectedNodeIds.has(c.target.nodeId));
    if (explicitlySelected || attachesToSelected) {
      seen.add(c.id);
      connectors.push(c);
    }
  }

  const { nodeEntries, connectorEntries } = computeFlipMoves(
    axis,
    nodes,
    connectors,
    selectedNodeIds,
  );

  return new FlipSelectionCommand(axis, nodeEntries, connectorEntries);
}
