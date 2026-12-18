/**
 * Context menu contribution for Format Painter plugin.
 * Registers "Copy Style" and "Paste Style" items on the shape context menu.
 */

import type {
  ContextMenuContribution,
  ContextMenuHostContext,
  ResolvedContextMenuItem,
  IDiagramEngine,
  NodeId,
  ConnectorId,
} from "@drwr/core";

import { copyStyleFrom, type CopySource } from "./copyStyle";
import { pasteStyleTo } from "./pasteStyle";
import type { StyleClipboard, PasteTargetSet } from "./types";

/** Mutable clipboard container shared between context menu and drag tool. */
export interface ClipboardHolder {
  current: StyleClipboard | null;
}

export function createFormatPainterMenuContribution(
  clipboardHolder: ClipboardHolder,
): ContextMenuContribution {
  return {
    id: "format-painter",
    menus: ["shape"],
    resolve(ctx: ContextMenuHostContext): readonly ResolvedContextMenuItem[] {
      const target = ctx.target as
        | {
            kind: "node" | "connector";
            nodeId?: NodeId;
            connectorId?: ConnectorId;
            selection: { nodeIds: readonly NodeId[]; connectorIds: readonly ConnectorId[] };
          }
        | undefined;

      if (target === undefined) return [];

      const items: ResolvedContextMenuItem[] = [];

      // Copy Style — always enabled
      items.push({
        id: "format-painter-copy",
        label: "Copy Style",
        run(): void {
          const source = resolveSource(ctx.engine, target);
          if (source !== null) {
            clipboardHolder.current = copyStyleFrom(source);
          }
        },
      });

      // Paste Style — disabled when clipboard empty
      items.push({
        id: "format-painter-paste",
        label: "Paste Style",
        disabled: clipboardHolder.current === null,
        run(): void {
          if (clipboardHolder.current === null) return;
          const targets: PasteTargetSet = {
            nodeIds: target.selection.nodeIds,
            connectorIds: target.selection.connectorIds,
          };
          pasteStyleTo(ctx.engine, targets, clipboardHolder.current);
        },
      });

      return items;
    },
  };
}

/** Resolve the single source element from the context menu target. */
function resolveSource(
  engine: IDiagramEngine,
  target: { kind: string; nodeId?: NodeId; connectorId?: ConnectorId },
): CopySource | null {
  const doc = engine.documentStore.getDocument();
  if (target.kind === "node" && target.nodeId !== undefined) {
    const node = doc.nodes.find((n) => n.id === target.nodeId);
    if (node !== undefined) return { kind: "node", node };
  } else if (target.kind === "connector" && target.connectorId !== undefined) {
    const connector = doc.connectors.find((c) => c.id === target.connectorId);
    if (connector !== undefined) return { kind: "connector", connector };
  }
  return null;
}
