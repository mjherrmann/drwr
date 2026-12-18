/**
 * Duplicate selection — clone multiple nodes + their internal connectors in one history entry.
 */

import type { EventBatch } from "../events/eventBatch";
import { eventBatch, connectorAdded, nodeAdded, sceneZIndexPatches } from "../events/eventPatches";
import { endpointNodeId } from "../geometry/endpoints";
import { BaseCommand } from "../history";
import type { SceneZIndexEntry } from "../history";
import type { NodeRegistry } from "../plugins/types";
import type { IDocumentStore } from "../store";
import type { ConnectorId, ConnectorRecord, DiagramDocument, NodeId, NodeRecord, Point } from "../types";
import { remapConnectorForPaste } from "../clipboard/remapConnector";
import { copyAdapterOwnedNodePayload } from "./copyAdapterOwnedNodePayload";
import { maxDocumentZIndex } from "./documentZIndex";
import { isFrameStackNode, planFrameBandInsert } from "./frameZBand";


function cloneNode(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  source: NodeRecord,
  offset: Point,
  zIndex: number,
): NodeRecord {
  const clone: NodeRecord = {
    ...source,
    id: store.createNodeId(),
    bounds: {
      ...source.bounds,
      x: source.bounds.x + offset.x,
      y: source.bounds.y + offset.y,
    },
    zIndex,
    style: { ...source.style },
    label: { ...source.label },
  };
  copyAdapterOwnedNodePayload(nodeRegistry, source, clone.id);
  return clone;
}

export class DuplicateSelectionCommand extends BaseCommand<"duplicateSelection"> {
  readonly kind = "duplicateSelection" as const;

  constructor(
    readonly nodes: readonly NodeRecord[],
    readonly connectors: readonly ConnectorRecord[],
    readonly label = "Duplicate selection",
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

export function createDuplicateSelectionCommand(
  nodeRegistry: NodeRegistry,
  store: IDocumentStore,
  nodeIds: readonly NodeId[],
  offset: Point,
): DuplicateSelectionCommand | null {
  const doc = store.getDocument();
  const sources = nodeIds.flatMap((nodeId) => {
    const source = doc.nodes.find((node) => node.id === nodeId);
    return source === undefined ? [] : [source];
  });
  if (sources.length === 0) return null;

  // Sort by zIndex to preserve relative layer order in clones.
  sources.sort((a, b) => a.zIndex - b.zIndex);

  const frameSources = sources.filter((source) =>
    isFrameStackNode(source, nodeRegistry),
  );
  const framePlan = planFrameBandInsert(doc, nodeRegistry, frameSources.length);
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
  for (const source of sources) {
    if (isFrameStackNode(source, nodeRegistry)) {
      const clone = cloneNode(nodeRegistry, store, source, offset, nextFrameZ);
      clones.push(clone);
      idMap.set(source.id, clone.id);
      nextFrameZ += 1;
    } else {
      const clone = cloneNode(nodeRegistry, store, source, offset, nextRestZ);
      clones.push(clone);
      idMap.set(source.id, clone.id);
      nextRestZ += 1;
    }
  }

  // Resolve connectors where both endpoints belong to duplicated nodes.
  const sourceNodeIds = new Set(nodeIds);
  const connectors: ConnectorRecord[] = [];
  for (const connector of doc.connectors) {
    const srcNodeId = endpointNodeId(connector.source);
    const tgtNodeId = endpointNodeId(connector.target);
    // Include only when both endpoints are attached to selected nodes.
    if (srcNodeId === undefined || tgtNodeId === undefined) continue;
    if (!sourceNodeIds.has(srcNodeId) || !sourceNodeIds.has(tgtNodeId)) continue;
    const remapped = remapConnectorForPaste(
      store,
      nodeRegistry,
      connector,
      idMap,
      offset,
      nextRestZ,
      doc,
    );
    connectors.push(remapped);
    nextRestZ += 1;
  }

  return new DuplicateSelectionCommand(clones, connectors, "Duplicate selection", framePlan.restBumps);
}

export function duplicateSelectionNodeIds(command: DuplicateSelectionCommand): readonly NodeId[] {
  return command.nodes.map((node) => node.id);
}

export function duplicateSelectionConnectorIds(command: DuplicateSelectionCommand): readonly ConnectorId[] {
  return command.connectors.map((connector) => connector.id);
}
