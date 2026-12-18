/**
 * Undoable image payload update (adapter-owned payload) with bounds resize.
 */

import {
  BaseCommand,
  eventBatch,
  nodeStyled,
  rectsEqual,
  scaleBoundsToMajorGrid,
  type DiagramDocument,
  type EventBatch,
  type IDocumentStore,
  type NodeId,
  type NodeRecord,
  type Rect,
} from "@drwr/core";

import { normalizeImagePayloadInput } from "./createImageNode";
import {
  getImagePayload,
  payloadToNodeData,
  setImagePayload,
  type ImageNodePayload,
} from "../shapes/image";

function requireNodeRecord(store: IDocumentStore, nodeId: NodeId, context: string): NodeRecord {
  const node = store.getDocument().nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function requireNodeInDoc(doc: DiagramDocument, nodeId: NodeId, context: string): NodeRecord {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function payloadsEqual(a: ImageNodePayload, b: ImageNodePayload): boolean {
  return (
    a.src === b.src &&
    a.naturalWidth === b.naturalWidth &&
    a.naturalHeight === b.naturalHeight &&
    a.contentHash === b.contentHash &&
    a.mime === b.mime
  );
}

export class SetImagePayloadCommand extends BaseCommand<"styleNode"> {
  readonly kind = "styleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previous: ImageNodePayload,
    readonly next: ImageNodePayload,
    readonly previousBounds: Rect,
    readonly nextBounds: Rect,
    readonly label = "Set image",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const node = requireNodeInDoc(doc, this.nodeId, "SetImagePayloadCommand.reduce");
    const data = payloadToNodeData(this.next);
    return eventBatch([
      nodeStyled({
        ...node,
        bounds: this.nextBounds,
        style: { ...node.style },
        data,
      }),
    ]);
  }

  syncAdapterEffects(phase: "forward" | "inverse"): void {
    setImagePayload(String(this.nodeId), phase === "forward" ? this.next : this.previous);
  }

  isNoOp(): boolean {
    return payloadsEqual(this.previous, this.next) && rectsEqual(this.previousBounds, this.nextBounds);
  }
}

export interface CreateSetImagePayloadOptions {
  readonly gridUnitPx?: number;
}

/**
 * Assign a validated data URL or thin Asset_Reference payload to an existing
 * Image_Node and resize bounds to natural aspect scaled to one major grid.
 */
export function createSetImagePayloadCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  dataUrlOrPayload: string | ImageNodePayload,
  naturalSize?: { readonly width: number; readonly height: number },
  options: CreateSetImagePayloadOptions = {},
): SetImagePayloadCommand {
  const next = normalizeImagePayloadInput(dataUrlOrPayload, naturalSize);

  const node = requireNodeRecord(store, nodeId, "createSetImagePayloadCommand");
  const gridUnit = options.gridUnitPx ?? store.getDocument().grid.gridUnitPx;
  const size = scaleBoundsToMajorGrid(
    {
      width: Math.max(1, next.naturalWidth),
      height: Math.max(1, next.naturalHeight),
    },
    gridUnit,
  );
  const previous = getImagePayload(String(nodeId));
  const nextBounds: Rect = {
    ...node.bounds,
    width: size.width,
    height: size.height,
  };
  return new SetImagePayloadCommand(
    nodeId,
    previous,
    next,
    { ...node.bounds },
    nextBounds,
  );
}
