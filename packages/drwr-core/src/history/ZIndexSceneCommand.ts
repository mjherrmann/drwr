/**
 * Compound z-index command — reorders nodes and/or connectors in one history entry.
 * Used when a stack move densifies the shared paint order across both kinds.
 */

import type { EventBatch } from "../events/eventBatch";
import {
  connectorZChanged,
  eventBatch,
  nodeZChanged,
} from "../events/eventPatches";
import { BaseCommand } from "./ExecutionCommand";
import type { ConnectorId, DiagramDocument, NodeId } from "../types";

export type SceneZIndexEntry =
  | {
      readonly kind: "node";
      readonly id: NodeId;
      readonly previousZIndex: number;
      readonly newZIndex: number;
    }
  | {
      readonly kind: "connector";
      readonly id: ConnectorId;
      readonly previousZIndex: number;
      readonly newZIndex: number;
    };

export class ZIndexSceneCommand extends BaseCommand<"zIndexScene"> {
  readonly kind = "zIndexScene" as const;

  constructor(
    readonly entries: readonly SceneZIndexEntry[],
    readonly label = "Change order",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch(
      this.entries.flatMap((entry) => {
        if (entry.kind === "node") {
          return [nodeZChanged(entry.id, entry.previousZIndex, entry.newZIndex)];
        }
        const connector = doc.connectors.find((c) => c.id === entry.id);
        if (connector === undefined) return [];
        return [
          connectorZChanged(
            { ...connector, zIndex: entry.newZIndex },
            entry.previousZIndex,
            entry.newZIndex,
          ),
        ];
      }),
    );
  }

  isNoOp(): boolean {
    return this.entries.every((entry) => entry.previousZIndex === entry.newZIndex);
  }
}

export function createZIndexSceneCommand(
  entries: readonly SceneZIndexEntry[],
): ZIndexSceneCommand | null {
  const active = entries.filter((entry) => entry.previousZIndex !== entry.newZIndex);
  if (active.length === 0) return null;
  return new ZIndexSceneCommand(active);
}
