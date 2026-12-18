/**
 * Compound move command — translates multiple nodes (and optional connector
 * free ends / waypoints) in one history entry.
 */

import type { EventBatch } from "../events/eventBatch";
import {
  connectorEndpointChanged,
  connectorRoutingChanged,
  eventBatch,
  nodeMoved,
} from "../events/eventPatches";
import { endpointRefsEqual, pointsEqual, rectsEqual } from "../geometry";
import { BaseCommand } from "./ExecutionCommand";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  EndpointRef,
  NodeId,
  Point,
  Rect,
} from "../types";

export interface NodeMoveEntry {
  readonly nodeId: NodeId;
  readonly previousBounds: Rect;
  readonly nextBounds: Rect;
}

export interface ConnectorMoveEntry {
  readonly connectorId: ConnectorId;
  readonly previousSource: EndpointRef;
  readonly previousTarget: EndpointRef;
  readonly previousWaypoints: readonly Point[];
  readonly nextSource: EndpointRef;
  readonly nextTarget: EndpointRef;
  readonly nextWaypoints: readonly Point[];
}

function waypointArraysEqual(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((point, i) => pointsEqual(point, b[i]!));
}

function requireConnector(doc: DiagramDocument, id: ConnectorId, operation: string): ConnectorRecord {
  const connector = doc.connectors.find((candidate) => candidate.id === id);
  if (connector === undefined) {
    throw new Error(`${operation} failed: no connector with id '${id}'`);
  }
  return connector;
}

export class MoveNodesCommand extends BaseCommand<"moveNodes"> {
  readonly kind = "moveNodes" as const;

  constructor(
    readonly entries: readonly NodeMoveEntry[],
    readonly label = "Move nodes",
    readonly connectorEntries: readonly ConnectorMoveEntry[] = [],
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const patches = this.entries.map((entry) =>
      nodeMoved(entry.nodeId, entry.previousBounds, entry.nextBounds),
    );

    for (const entry of this.connectorEntries) {
      const connector = requireConnector(doc, entry.connectorId, "MoveNodesCommand.reduce");
      let working = connector;
      if (!endpointRefsEqual(entry.previousSource, entry.nextSource)) {
        working = { ...working, source: entry.nextSource };
        patches.push(
          connectorEndpointChanged(
            working,
            "source",
            entry.previousSource,
            entry.nextSource,
          ),
        );
      }
      if (!endpointRefsEqual(entry.previousTarget, entry.nextTarget)) {
        working = { ...working, target: entry.nextTarget };
        patches.push(
          connectorEndpointChanged(
            working,
            "target",
            entry.previousTarget,
            entry.nextTarget,
          ),
        );
      }
      if (!waypointArraysEqual(entry.previousWaypoints, entry.nextWaypoints)) {
        working = { ...working, waypoints: entry.nextWaypoints };
        patches.push(
          connectorRoutingChanged(working, connector.routing, connector.routing),
        );
      }
    }

    return eventBatch(patches);
  }

  isNoOp(): boolean {
    const nodesNoOp = this.entries.every((entry) =>
      rectsEqual(entry.previousBounds, entry.nextBounds),
    );
    const connectorsNoOp = this.connectorEntries.every(
      (entry) =>
        endpointRefsEqual(entry.previousSource, entry.nextSource) &&
        endpointRefsEqual(entry.previousTarget, entry.nextTarget) &&
        waypointArraysEqual(entry.previousWaypoints, entry.nextWaypoints),
    );
    return nodesNoOp && connectorsNoOp;
  }
}

export function createMoveNodesCommand(
  entries: readonly NodeMoveEntry[],
  label = "Move nodes",
  connectorEntries: readonly ConnectorMoveEntry[] = [],
): MoveNodesCommand {
  return new MoveNodesCommand(entries, label, connectorEntries);
}
