import type { DiagramPlugin, NodeTypeDefinition } from "@drwr/core";

import {
  CODE_BLOCK_TYPE_ID,
  createCodeBlockNodeType,
  payloadFromNodeData as codePayloadFromData,
  setCodeBlockPayload,
} from "./shapes/codeBlock";
import {
  IMAGE_TYPE_ID,
  createImageNodeType,
  payloadFromNodeData as imagePayloadFromData,
  setImagePayload,
} from "./shapes/image";

export const CONTENT_SHAPES_PLUGIN_ID = "plugin-shapes-content";

export function createContentShapeNodeTypes(): NodeTypeDefinition[] {
  return [createImageNodeType(), createCodeBlockNodeType()];
}

/**
 * Pull adapter-owned payloads from CRDT-synced `node.data` into the local Maps.
 * Remote `document.sync` / `ops.notify` replace the store without running
 * content commands, so overlays (CodeMirror) and getters that omit `node`
 * would otherwise see empty content.
 */
export function hydrateContentPayloadsFromDocument(
  nodes: readonly {
    readonly id: unknown;
    readonly type: string;
    readonly data?: Record<string, unknown>;
  }[],
): void {
  for (const node of nodes) {
    if (node.data === undefined) continue;
    if (node.type === CODE_BLOCK_TYPE_ID) {
      setCodeBlockPayload(String(node.id), codePayloadFromData(node.data));
    } else if (node.type === IMAGE_TYPE_ID) {
      setImagePayload(String(node.id), imagePayloadFromData(node.data));
    }
  }
}

/** Registers image and code-block node types only. */
export const contentShapesPlugin: DiagramPlugin = {
  id: CONTENT_SHAPES_PLUGIN_ID,
  install(ctx): void {
    for (const nodeType of createContentShapeNodeTypes()) {
      ctx.nodeRegistry.register(nodeType);
    }
    const hydrate = (): void => {
      hydrateContentPayloadsFromDocument(ctx.engine.documentStore.getDocument().nodes);
    };
    ctx.engine.eventBus.on("document:loaded", hydrate);
  },
};
