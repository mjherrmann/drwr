/**
 * Multi-target style commands — one history entry, N patches.
 */

import type { EventBatch } from "../events/eventBatch";
import { connectorStyled, eventBatch, nodeStyled } from "../events/eventPatches";
import { BaseCommand } from "../history";
import type { IDocumentStore } from "../store";
import { isLeafInsideLockedUnit } from "../selection/lockGates";
import type {
  ConnectorId,
  ConnectorStyle,
  DiagramDocument,
  NodeId,
  ShapeStyle,
} from "../types";
import { requireConnector, requireConnectorInDoc, requireNode, requireNodeInDoc } from "./access";


/** Caller-supplied node style patch for {@link createBatchUpdateNodeStyleCommand}. */
export type NodeStylePatchEntry = {
  readonly nodeId: NodeId;
  readonly patch: Partial<ShapeStyle>;
};

/** Caller-supplied connector style patch for {@link createBatchUpdateConnectorStyleCommand}. */
export type ConnectorStylePatchEntry = {
  readonly connectorId: ConnectorId;
  readonly patch: Partial<ConnectorStyle>;
};

type ResolvedNodeStyleEntry = {
  readonly nodeId: NodeId;
  readonly patch: Partial<ShapeStyle>;
  readonly previousStyle: ShapeStyle;
};

type ResolvedConnectorStyleEntry = {
  readonly connectorId: ConnectorId;
  readonly patch: Partial<ConnectorStyle>;
  readonly previousStyle: ConnectorStyle;
};

function nodeStylePatchIsNoOp(previous: ShapeStyle, patch: Partial<ShapeStyle>): boolean {
  const keys = Object.keys(patch) as (keyof ShapeStyle)[];
  return keys.every((key) => patch[key] === previous[key]);
}

function connectorStylePatchIsNoOp(
  previous: ConnectorStyle,
  patch: Partial<ConnectorStyle>,
): boolean {
  const keys = Object.keys(patch) as (keyof ConnectorStyle)[];
  return keys.every((key) => patch[key] === previous[key]);
}

/** Batch node style update — history kind `"styleNodes"`. */
export class BatchUpdateNodeStyleCommand extends BaseCommand<"styleNodes"> {
  readonly kind = "styleNodes" as const;

  constructor(
    readonly entries: readonly ResolvedNodeStyleEntry[],
    readonly label = "Update styles",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        const node = requireNodeInDoc(doc, entry.nodeId, "BatchUpdateNodeStyleCommand.reduce");
        return nodeStyled({ ...node, style: { ...node.style, ...entry.patch } });
      }),
    );
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every((entry) => nodeStylePatchIsNoOp(entry.previousStyle, entry.patch))
    );
  }
}

export function createBatchUpdateNodeStyleCommand(
  store: IDocumentStore,
  entries: readonly NodeStylePatchEntry[],
): BatchUpdateNodeStyleCommand {
  const doc = store.getDocument();
  const resolved: ResolvedNodeStyleEntry[] = entries
    .filter(
      (entry) =>
        !isLeafInsideLockedUnit(doc, { kind: "node", id: entry.nodeId }),
    )
    .map((entry) => {
      const node = requireNode(store, entry.nodeId, "createBatchUpdateNodeStyleCommand");
      return {
        nodeId: entry.nodeId,
        patch: entry.patch,
        previousStyle: node.style,
      };
    });
  return new BatchUpdateNodeStyleCommand(resolved);
}

/** Batch connector style update — history kind `"styleConnectors"`. */
export class BatchUpdateConnectorStyleCommand extends BaseCommand<"styleConnectors"> {
  readonly kind = "styleConnectors" as const;

  constructor(
    readonly entries: readonly ResolvedConnectorStyleEntry[],
    readonly label = "Update styles",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        const connector = requireConnectorInDoc(
          doc,
          entry.connectorId,
          "BatchUpdateConnectorStyleCommand.reduce",
        );
        return connectorStyled({
          ...connector,
          style: { ...connector.style, ...entry.patch },
        });
      }),
    );
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every((entry) =>
        connectorStylePatchIsNoOp(entry.previousStyle, entry.patch),
      )
    );
  }
}

export function createBatchUpdateConnectorStyleCommand(
  store: IDocumentStore,
  entries: readonly ConnectorStylePatchEntry[],
): BatchUpdateConnectorStyleCommand {
  const doc = store.getDocument();
  const resolved: ResolvedConnectorStyleEntry[] = entries
    .filter(
      (entry) =>
        !isLeafInsideLockedUnit(doc, { kind: "connector", id: entry.connectorId }),
    )
    .map((entry) => {
      const connector = requireConnector(
        store,
        entry.connectorId,
        "createBatchUpdateConnectorStyleCommand",
      );
      return {
        connectorId: entry.connectorId,
        patch: entry.patch,
        previousStyle: connector.style,
      };
    });
  return new BatchUpdateConnectorStyleCommand(resolved);
}
