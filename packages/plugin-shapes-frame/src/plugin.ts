import type { DiagramPlugin, NodeTypeDefinition } from "@drwr/core";

import { createFrameNodeType } from "./shapes/frame";

export const FRAME_SHAPES_PLUGIN_ID = "plugin-shapes-frame";

export function createFrameShapeNodeTypes(): NodeTypeDefinition[] {
  return [createFrameNodeType()];
}

/** Registers the frame node type via Plugin_Host install. */
export const frameShapesPlugin: DiagramPlugin = {
  id: FRAME_SHAPES_PLUGIN_ID,
  install(ctx): void {
    for (const nodeType of createFrameShapeNodeTypes()) {
      ctx.nodeRegistry.register(nodeType);
    }
  },
};
