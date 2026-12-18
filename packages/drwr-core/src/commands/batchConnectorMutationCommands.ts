/**
 * Multi-target connector routing / arrows / endpoint commands — one history entry, N patches.
 */

import type { EventBatch } from "../events/eventBatch";
import {
  connectorEndpointChanged,
  connectorRoutingChanged,
  connectorStyled,
  eventBatch,
} from "../events/eventPatches";
import { endpointRefsEqual, pointsEqual } from "../geometry";
import type { ConnectorEndpointPatchEntry } from "../geometry";
import { BaseCommand } from "../history";
import type { IDocumentStore } from "../store";
import type {
  ArrowHeadKind,
  ConnectorId,
  ConnectorRecord,
  ConnectorRouting,
  DiagramDocument,
  EndpointRef,
  Point,
} from "../types";
import { requireConnector, requireConnectorInDoc } from "./access";


export type { ConnectorEndpointPatchEntry };

type ResolvedRoutingEntry = {
  readonly connectorId: ConnectorId;
  readonly previousRouting: ConnectorRouting;
  readonly previousWaypoints: readonly Point[];
  readonly newRouting: ConnectorRouting;
  readonly newWaypoints: readonly Point[];
};

type ResolvedArrowsEntry = {
  readonly connectorId: ConnectorId;
  readonly previousArrowStart: ArrowHeadKind | undefined;
  readonly previousArrowEnd: ArrowHeadKind | undefined;
  readonly newArrowStart: ArrowHeadKind | undefined;
  readonly newArrowEnd: ArrowHeadKind | undefined;
};

function waypointArraysEqual(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((point, i) => pointsEqual(point, b[i] as Point));
}

function arrowsPatch(
  arrowStart: ArrowHeadKind | undefined,
  arrowEnd: ArrowHeadKind | undefined,
): Partial<ConnectorRecord> {
  return { arrowStart, arrowEnd } as unknown as Partial<ConnectorRecord>;
}

/** Caller-supplied routing patch for {@link createBatchUpdateConnectorRoutingCommand}. */
export type ConnectorRoutingPatchEntry = {
  readonly connectorId: ConnectorId;
  readonly newRouting: ConnectorRouting;
  readonly newWaypoints: readonly Point[];
};

/** Caller-supplied arrows patch for {@link createBatchUpdateConnectorArrowsCommand}. */
export type ConnectorArrowsPatchEntry = {
  readonly connectorId: ConnectorId;
  readonly newArrowStart: ArrowHeadKind | undefined;
  readonly newArrowEnd: ArrowHeadKind | undefined;
};

/** Batch routing update — history kind `"routingChanges"`. */
export class BatchUpdateConnectorRoutingCommand extends BaseCommand<"routingChanges"> {
  readonly kind = "routingChanges" as const;

  constructor(
    readonly entries: readonly ResolvedRoutingEntry[],
    readonly label = "Change routing",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        const connector = requireConnectorInDoc(
          doc,
          entry.connectorId,
          "BatchUpdateConnectorRoutingCommand.reduce",
        );
        return connectorRoutingChanged(
          {
            ...connector,
            routing: entry.newRouting,
            waypoints: entry.newWaypoints,
          },
          entry.previousRouting,
          entry.newRouting,
        );
      }),
    );
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every(
        (entry) =>
          entry.previousRouting === entry.newRouting &&
          waypointArraysEqual(entry.previousWaypoints, entry.newWaypoints),
      )
    );
  }
}

export function createBatchUpdateConnectorRoutingCommand(
  store: IDocumentStore,
  entries: readonly ConnectorRoutingPatchEntry[],
): BatchUpdateConnectorRoutingCommand {
  const resolved: ResolvedRoutingEntry[] = entries.map((entry) => {
    const connector = requireConnector(
      store,
      entry.connectorId,
      "createBatchUpdateConnectorRoutingCommand",
    );
    return {
      connectorId: entry.connectorId,
      previousRouting: connector.routing,
      previousWaypoints: connector.waypoints,
      newRouting: entry.newRouting,
      newWaypoints: entry.newWaypoints,
    };
  });
  return new BatchUpdateConnectorRoutingCommand(resolved);
}

/** Batch arrows update — history kind `"arrowsChanges"`. */
export class BatchUpdateConnectorArrowsCommand extends BaseCommand<"arrowsChanges"> {
  readonly kind = "arrowsChanges" as const;

  constructor(
    readonly entries: readonly ResolvedArrowsEntry[],
    readonly label = "Update arrows",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        const connector = requireConnectorInDoc(
          doc,
          entry.connectorId,
          "BatchUpdateConnectorArrowsCommand.reduce",
        );
        return connectorStyled({
          ...connector,
          ...arrowsPatch(entry.newArrowStart, entry.newArrowEnd),
        } as ConnectorRecord);
      }),
    );
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every(
        (entry) =>
          entry.previousArrowStart === entry.newArrowStart &&
          entry.previousArrowEnd === entry.newArrowEnd,
      )
    );
  }
}

export function createBatchUpdateConnectorArrowsCommand(
  store: IDocumentStore,
  entries: readonly ConnectorArrowsPatchEntry[],
): BatchUpdateConnectorArrowsCommand {
  const resolved: ResolvedArrowsEntry[] = entries.map((entry) => {
    const connector = requireConnector(
      store,
      entry.connectorId,
      "createBatchUpdateConnectorArrowsCommand",
    );
    return {
      connectorId: entry.connectorId,
      previousArrowStart: connector.arrowStart,
      previousArrowEnd: connector.arrowEnd,
      newArrowStart: entry.newArrowStart,
      newArrowEnd: entry.newArrowEnd,
    };
  });
  return new BatchUpdateConnectorArrowsCommand(resolved);
}

type ResolvedEndpointEntry = {
  readonly connectorId: ConnectorId;
  readonly role: "source" | "target";
  readonly previousEndpoint: EndpointRef;
  readonly newEndpoint: EndpointRef;
};

/** Batch endpoint update — history kind `"endpointChanges"`. */
export class BatchUpdateConnectorEndpointsCommand extends BaseCommand<"endpointChanges"> {
  readonly kind = "endpointChanges" as const;

  constructor(
    readonly entries: readonly ResolvedEndpointEntry[],
    readonly label = "Distribute connectors",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    // Fold per-connector so dual-end patches on one connector do not clobber.
    const working = new Map<ConnectorId, ConnectorRecord>();
    const patches = this.entries.map((entry) => {
      const base =
        working.get(entry.connectorId) ??
        requireConnectorInDoc(
          doc,
          entry.connectorId,
          "BatchUpdateConnectorEndpointsCommand.reduce",
        );
      const next =
        entry.role === "source"
          ? { ...base, source: entry.newEndpoint }
          : { ...base, target: entry.newEndpoint };
      working.set(entry.connectorId, next);
      return connectorEndpointChanged(
        next,
        entry.role,
        entry.previousEndpoint,
        entry.newEndpoint,
      );
    });
    return eventBatch(patches);
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every((entry) =>
        endpointRefsEqual(entry.previousEndpoint, entry.newEndpoint),
      )
    );
  }
}

export function createBatchUpdateConnectorEndpointsCommand(
  store: IDocumentStore,
  entries: readonly ConnectorEndpointPatchEntry[],
): BatchUpdateConnectorEndpointsCommand {
  const resolved: ResolvedEndpointEntry[] = entries.map((entry) => {
    const connector = requireConnector(
      store,
      entry.connectorId,
      "createBatchUpdateConnectorEndpointsCommand",
    );
    const previousEndpoint = entry.role === "source" ? connector.source : connector.target;
    return {
      connectorId: entry.connectorId,
      role: entry.role,
      previousEndpoint,
      newEndpoint: entry.newEndpoint,
    };
  });
  return new BatchUpdateConnectorEndpointsCommand(resolved);
}
