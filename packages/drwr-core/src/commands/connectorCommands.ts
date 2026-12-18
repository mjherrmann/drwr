/**
 * Connector lifecycle, routing, and waypoint commands.
 *
 * Waypoint commands read the connector's current waypoint array and produce a new
 * array (insert / replace / remove) as Sync patches via `reduce`.
 * `MoveWaypointCommand` merges across a drag on the same connector + index.
 */

import type { EventBatch } from "../events/eventBatch";
import {
  connectorAdded,
  connectorEndpointChanged,
  connectorRemoved,
  connectorRoutingChanged,
  connectorStyled,
  connectorWaypointAdded,
  connectorWaypointMoved,
  connectorWaypointRemoved,
  eventBatch,
} from "../events/eventPatches";
import { endpointRefsEqual, pointsEqual } from "../geometry";
import { BaseCommand } from "../history";
import type { ExecutionCommand } from "../history";
import type {
  ArrowHeadKind,
  ConnectorId,
  ConnectorRecord,
  ConnectorRouting,
  DiagramDocument,
  EndpointRef,
  Point,
} from "../types";
import {
  insertWaypoint,
  removeWaypoint,
  replaceWaypoint,
  requireConnectorInDoc,
} from "./access";

export class AddConnectorCommand extends BaseCommand<"addConnector"> {
  readonly kind = "addConnector" as const;

  constructor(
    readonly connector: ConnectorRecord,
    readonly label = "Add connector",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([connectorAdded(this.connector)]);
  }
}

export class RemoveConnectorCommand extends BaseCommand<"removeConnector"> {
  readonly kind = "removeConnector" as const;

  constructor(
    readonly connector: ConnectorRecord,
    readonly label = "Delete connector",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([connectorRemoved(this.connector.id)]);
  }
}

export class UpdateConnectorRoutingCommand extends BaseCommand<"routingChange"> {
  readonly kind = "routingChange" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly previousRouting: ConnectorRouting,
    readonly previousWaypoints: readonly Point[],
    readonly newRouting: ConnectorRouting,
    readonly newWaypoints: readonly Point[],
    readonly label = "Change routing",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "UpdateConnectorRoutingCommand.reduce",
    );
    return eventBatch([
      connectorRoutingChanged(
        { ...connector, routing: this.newRouting, waypoints: this.newWaypoints },
        this.previousRouting,
        this.newRouting,
      ),
    ]);
  }

  isNoOp(): boolean {
    return (
      this.previousRouting === this.newRouting &&
      waypointArraysEqual(this.previousWaypoints, this.newWaypoints)
    );
  }
}

export class UpdateConnectorArrowsCommand extends BaseCommand<"arrowsChange"> {
  readonly kind = "arrowsChange" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly previousArrowStart: ArrowHeadKind | undefined,
    readonly previousArrowEnd: ArrowHeadKind | undefined,
    readonly newArrowStart: ArrowHeadKind | undefined,
    readonly newArrowEnd: ArrowHeadKind | undefined,
    readonly label = "Update arrows",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "UpdateConnectorArrowsCommand.reduce",
    );
    const next = {
      ...connector,
      ...arrowsPatch(this.newArrowStart, this.newArrowEnd),
    } as ConnectorRecord;
    return eventBatch([connectorStyled(next)]);
  }

  isNoOp(): boolean {
    return (
      this.previousArrowStart === this.newArrowStart &&
      this.previousArrowEnd === this.newArrowEnd
    );
  }
}

export class AddWaypointCommand extends BaseCommand<"waypointAdd"> {
  readonly kind = "waypointAdd" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly index: number,
    readonly point: Point,
    /** Waypoint count captured at gesture begin; when preview already inserted, apply updates position only. */
    readonly priorWaypointCount?: number,
    readonly label = "Add waypoint",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(doc, this.connectorId, "AddWaypointCommand.reduce");
    const alreadyInserted =
      this.priorWaypointCount !== undefined &&
      connector.waypoints.length > this.priorWaypointCount;
    const waypoints = alreadyInserted
      ? replaceWaypoint(connector.waypoints, this.index, this.point)
      : insertWaypoint(connector.waypoints, this.index, this.point);
    const next = { ...connector, waypoints };
    return eventBatch([
      alreadyInserted
        ? connectorWaypointMoved(next, this.index)
        : connectorWaypointAdded(next, this.index),
    ]);
  }
}

export class MoveWaypointCommand extends BaseCommand<"waypointMove"> {
  readonly kind = "waypointMove" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly index: number,
    readonly previousPoint: Point,
    readonly newPoint: Point,
    readonly label = "Move waypoint",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(doc, this.connectorId, "MoveWaypointCommand.reduce");
    const next = {
      ...connector,
      waypoints: replaceWaypoint(connector.waypoints, this.index, this.newPoint),
    };
    return eventBatch([connectorWaypointMoved(next, this.index)]);
  }

  merge(next: ExecutionCommand<"waypointMove">): ExecutionCommand<"waypointMove"> | null {
    const other = next as MoveWaypointCommand;
    if (other.connectorId !== this.connectorId || other.index !== this.index) return null;
    return new MoveWaypointCommand(
      this.connectorId,
      this.index,
      this.previousPoint,
      other.newPoint,
      this.label,
    );
  }

  isNoOp(): boolean {
    return pointsEqual(this.previousPoint, this.newPoint);
  }
}

export type ConnectorEndpointRole = "source" | "target";

export class UpdateConnectorEndpointCommand extends BaseCommand<"endpointChange"> {
  readonly kind = "endpointChange" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly role: ConnectorEndpointRole,
    readonly previousEndpoint: EndpointRef,
    readonly newEndpoint: EndpointRef,
    readonly label = "Reconnect connector endpoint",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "UpdateConnectorEndpointCommand.reduce",
    );
    const next =
      this.role === "source"
        ? { ...connector, source: this.newEndpoint }
        : { ...connector, target: this.newEndpoint };
    return eventBatch([
      connectorEndpointChanged(next, this.role, this.previousEndpoint, this.newEndpoint),
    ]);
  }

  isNoOp(): boolean {
    return endpointRefsEqual(this.previousEndpoint, this.newEndpoint);
  }
}

export class RemoveWaypointCommand extends BaseCommand<"waypointRemove"> {
  readonly kind = "waypointRemove" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly index: number,
    readonly removedPoint: Point,
    readonly label = "Remove waypoint",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "RemoveWaypointCommand.reduce",
    );
    const next = {
      ...connector,
      waypoints: removeWaypoint(connector.waypoints, this.index),
    };
    return eventBatch([connectorWaypointRemoved(next, this.index)]);
  }
}

function waypointArraysEqual(a: readonly Point[], b: readonly Point[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((point, i) => pointsEqual(point, b[i] as Point));
}

/**
 * Build an arrows patch that may set fields to `undefined` (removal). Cast around
 * `exactOptionalPropertyTypes` the same way the label commands do.
 */
function arrowsPatch(
  arrowStart: ArrowHeadKind | undefined,
  arrowEnd: ArrowHeadKind | undefined,
): Partial<ConnectorRecord> {
  return { arrowStart, arrowEnd } as unknown as Partial<ConnectorRecord>;
}
