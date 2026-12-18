/**
 * Paste selection — clone clipboard nodes + remappable connectors in one history entry.
 */

import type { EventBatch } from "../events/eventBatch";
import {
  connectorAdded,
  eventBatch,
  nodeAdded,
  sceneZIndexPatches,
} from "../events/eventPatches";
import { BaseCommand } from "../history";
import type { SceneZIndexEntry } from "../history";
import type { NodeRegistry } from "../plugins/types";
import type { IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  DiagramDocument,
  NodeId,
  NodeRecord,
  Point,
} from "../types";
import { maxDocumentZIndex } from "../commands/documentZIndex";
import { isFrameStackNode, planFrameBandInsert } from "../commands/frameZBand";
import type { SelectionClipboardNodeEntry, SelectionClipboardPayload } from "./types";
import { remapConnectorForPaste } from "./remapConnector";


function asAdapterRecord(payload: unknown): Record<string, unknown> {
  if (typeof payload === "object" && payload !== null && !Array.isArray(payload)) {
    return payload as Record<string, unknown>;
  }
  return {};
}

function rebindAdapterPayload(
  nodeRegistry: NodeRegistry,
  entry: SelectionClipboardNodeEntry,
  cloneId: NodeId,
): void {
  const def = nodeRegistry.get(entry.node.type);
  if (def === undefined) return;
  def.renderers.json.deserialize(asAdapterRecord(entry.adapterPayload), {
    nodeId: String(cloneId),
  });
}

function cloneNodeFromEntry(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  entry: SelectionClipboardNodeEntry,
  offset: Point,
  zIndex: number,
): { readonly clone: NodeRecord; readonly sourceId: NodeId } {
  const source = entry.node;
  const cloneId = store.createNodeId();
  const clone: NodeRecord = {
    ...source,
    id: cloneId,
    bounds: {
      ...source.bounds,
      x: source.bounds.x + offset.x,
      y: source.bounds.y + offset.y,
    },
    zIndex,
    style: { ...source.style },
    label: { ...source.label },
  };
  rebindAdapterPayload(nodeRegistry, entry, cloneId);
  return { clone, sourceId: source.id };
}

export class PasteSelectionCommand extends BaseCommand<"pasteSelection"> {
  readonly kind = "pasteSelection" as const;

  constructor(
    readonly nodes: readonly NodeRecord[],
    readonly connectors: readonly ConnectorRecord[],
    readonly label = "Paste selection",
    readonly zAdjustments: readonly SceneZIndexEntry[] = [],
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    return eventBatch([
      ...sceneZIndexPatches(doc.nodes, doc.connectors, this.zAdjustments, "forward"),
      ...this.nodes.map((node) => nodeAdded(node)),
      ...this.connectors.map((connector) => connectorAdded(connector)),
    ]);
  }

  isNoOp(): boolean {
    return this.nodes.length === 0 && this.connectors.length === 0;
  }
}

/**
 * Build a paste command from a clipboard payload.
 * Returns `null` when nothing can be materialized (no nodes and no remappable connectors).
 *
 * @param sourceDocument — document the clipboard was cut/copied from (for orphan port → free)
 */
export function createPasteSelectionCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  payload: SelectionClipboardPayload,
  offset: Point,
  sourceDocument: ReturnType<IDocumentStore["getDocument"]> = store.getDocument(),
): PasteSelectionCommand | null {
  const doc = store.getDocument();
  const frameCount = payload.nodes.filter((entry) =>
    isFrameStackNode(entry.node, nodeRegistry),
  ).length;
  const framePlan = planFrameBandInsert(doc, nodeRegistry, frameCount);
  let nextFrameZ = framePlan.firstZ;
  let nextRestZ = maxDocumentZIndex(store) + 1;
  if (framePlan.restBumps.length > 0) {
    const bumpedMax = Math.max(
      ...framePlan.restBumps.map((entry) => entry.newZIndex),
      nextRestZ - 1,
    );
    nextRestZ = bumpedMax + 1;
  }
  const clones: NodeRecord[] = [];
  const idMap = new Map<NodeId, NodeId>();

  for (const entry of payload.nodes) {
    const useFrameBand = isFrameStackNode(entry.node, nodeRegistry);
    const zIndex = useFrameBand ? nextFrameZ : nextRestZ;
    if (useFrameBand) {
      nextFrameZ += 1;
    } else {
      nextRestZ += 1;
    }
    const { clone, sourceId } = cloneNodeFromEntry(
      nodeRegistry,
      store,
      entry,
      offset,
      zIndex,
    );
    clones.push(clone);
    idMap.set(sourceId, clone.id);
  }

  const remapped: ConnectorRecord[] = [];
  for (const connector of payload.connectors) {
    const candidateZ = nextRestZ;
    remapped.push(
      remapConnectorForPaste(
        store,
        nodeRegistry,
        connector,
        idMap,
        offset,
        candidateZ,
        sourceDocument,
      ),
    );
    nextRestZ += 1;
  }

  if (clones.length === 0 && remapped.length === 0) {
    return null;
  }

  return new PasteSelectionCommand(
    clones,
    remapped,
    "Paste selection",
    framePlan.restBumps,
  );
}

export function pasteSelectionNodeIds(
  command: PasteSelectionCommand,
): readonly NodeId[] {
  return command.nodes.map((node) => node.id);
}

export function pasteSelectionConnectorIds(
  command: PasteSelectionCommand,
): readonly ConnectorId[] {
  return command.connectors.map((connector) => connector.id);
}
