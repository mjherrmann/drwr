/**
 * Multi-target label commands — one history entry, N label mutations.
 */

import type { EventBatch } from "../events/eventBatch";
import { connectorStyled, eventBatch, nodeStyled } from "../events/eventPatches";
import { BaseCommand, type LabelTarget } from "../history";
import type { NodeRegistry } from "../plugins/types";
import { DEFAULT_NODE_LABEL, type IDocumentStore } from "../store";
import { isLeafInsideLockedUnit } from "../selection/lockGates";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  DiagramLabel,
  LabelHorizontalAlign,
  LabelVerticalAlign,
  NodeId,
} from "../types";
import { requireConnector, requireConnectorInDoc, requireNode, requireNodeInDoc } from "./access";

import {
  createSetConnectorLabelColorCommand,
  createSetConnectorLabelFontFamilyCommand,
  createSetConnectorLabelFontSizeCommand,
  createSetConnectorLabelFontWeightCommand,
  createSetConnectorLabelOpacityCommand,
  createSetConnectorLabelTextCommand,
  createSetConnectorLabelVerticalAdjustCommand,
  createSetNodeLabelAlignmentCommand,
  createSetNodeLabelColorCommand,
  createSetNodeLabelFontFamilyCommand,
  createSetNodeLabelFontSizeCommand,
  createSetNodeLabelFontWeightCommand,
  createSetNodeLabelOpacityCommand,
  createSetNodeLabelTextCommand,
  createSetNodeLabelVerticalAdjustCommand,
} from "./factories";
import { labelsEqual, SetLabelCommand } from "./styleCommands";

type ResolvedLabelEntry = {
  readonly target: LabelTarget;
  readonly previousLabel: DiagramLabel | undefined;
  readonly newLabel: DiagramLabel | undefined;
};

/** Batch label update — history kind `"setLabels"`. */
export class BatchSetLabelCommand extends BaseCommand<"setLabels"> {
  readonly kind = "setLabels" as const;

  constructor(
    readonly entries: readonly ResolvedLabelEntry[],
    readonly label = "Edit labels",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.map((entry) => {
        if (entry.target.kind === "node") {
          const node = requireNodeInDoc(doc, entry.target.id, "BatchSetLabelCommand.reduce");
          return nodeStyled({
            ...node,
            label: entry.newLabel ?? DEFAULT_NODE_LABEL,
          });
        }
        const connector = requireConnectorInDoc(
          doc,
          entry.target.id,
          "BatchSetLabelCommand.reduce",
        );
        return connectorStyled({
          ...connector,
          label: entry.newLabel,
        } as ConnectorRecord);
      }),
    );
  }

  isNoOp(): boolean {
    return (
      this.entries.length === 0 ||
      this.entries.every((entry) => labelsEqual(entry.previousLabel, entry.newLabel))
    );
  }

}

function batchFromSingleCommands(
  commands: readonly SetLabelCommand[],
  label: string,
): BatchSetLabelCommand {
  return new BatchSetLabelCommand(
    commands.map((cmd) => ({
      target: cmd.target,
      previousLabel: cmd.previousLabel,
      newLabel: cmd.newLabel,
    })),
    label,
  );
}

function unlockedNodeIds(store: IDocumentStore, nodeIds: readonly NodeId[]): NodeId[] {
  const doc = store.getDocument();
  return nodeIds.filter(
    (nodeId) => !isLeafInsideLockedUnit(doc, { kind: "node", id: nodeId }),
  );
}

function unlockedConnectorIds(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
): ConnectorId[] {
  const doc = store.getDocument();
  return connectorIds.filter(
    (connectorId) =>
      !isLeafInsideLockedUnit(doc, { kind: "connector", id: connectorId }),
  );
}

export function createBatchSetNodeLabelTextCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  text: string,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelTextCommand");
    return createSetNodeLabelTextCommand(store, nodeId, text);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelTextCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  text: string,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelTextCommand");
    return createSetConnectorLabelTextCommand(store, connectorId, text);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelFontSizeCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  fontSize: number,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelFontSizeCommand");
    return createSetNodeLabelFontSizeCommand(store, nodeId, fontSize);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelFontSizeCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  fontSize: number,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelFontSizeCommand");
    return createSetConnectorLabelFontSizeCommand(store, connectorId, fontSize);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelFontFamilyCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  fontFamily: string,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelFontFamilyCommand");
    return createSetNodeLabelFontFamilyCommand(store, nodeId, fontFamily);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelFontFamilyCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  fontFamily: string,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelFontFamilyCommand");
    return createSetConnectorLabelFontFamilyCommand(store, connectorId, fontFamily);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelFontWeightCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  fontWeight: number,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelFontWeightCommand");
    return createSetNodeLabelFontWeightCommand(store, nodeId, fontWeight);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelFontWeightCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  fontWeight: number,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelFontWeightCommand");
    return createSetConnectorLabelFontWeightCommand(store, connectorId, fontWeight);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelVerticalAdjustCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  verticalAdjust: number,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelVerticalAdjustCommand");
    return createSetNodeLabelVerticalAdjustCommand(store, nodeId, verticalAdjust);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelVerticalAdjustCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  verticalAdjust: number,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelVerticalAdjustCommand");
    return createSetConnectorLabelVerticalAdjustCommand(store, connectorId, verticalAdjust);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelColorCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  color: string,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelColorCommand");
    return createSetNodeLabelColorCommand(store, nodeId, color);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelColorCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  color: string,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelColorCommand");
    return createSetConnectorLabelColorCommand(store, connectorId, color);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelOpacityCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  opacity: number,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelOpacityCommand");
    return createSetNodeLabelOpacityCommand(store, nodeId, opacity);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetConnectorLabelOpacityCommand(
  store: IDocumentStore,
  connectorIds: readonly ConnectorId[],
  opacity: number,
): BatchSetLabelCommand {
  const entries = unlockedConnectorIds(store, connectorIds).map((connectorId) => {
    requireConnector(store, connectorId, "createBatchSetConnectorLabelOpacityCommand");
    return createSetConnectorLabelOpacityCommand(store, connectorId, opacity);
  });
  return batchFromSingleCommands(entries, "Edit labels");
}

export function createBatchSetNodeLabelAlignmentCommand(
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  align: LabelHorizontalAlign,
  verticalAlign: LabelVerticalAlign,
  registry?: NodeRegistry,
): BatchSetLabelCommand {
  const entries = unlockedNodeIds(store, nodeIds).map((nodeId) => {
    requireNode(store, nodeId, "createBatchSetNodeLabelAlignmentCommand");
    return createSetNodeLabelAlignmentCommand(
      store,
      nodeId,
      align,
      verticalAlign,
      registry,
    );
  });
  return batchFromSingleCommands(entries, "Edit labels");
}
