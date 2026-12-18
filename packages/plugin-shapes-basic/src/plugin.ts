import type { DiagramPlugin } from "@drwr/core";

import { createBasicShapeNodeTypes } from "./shapes";
import { registerBasicShapeSelectionTools } from "./selectionTools";

export const BASIC_SHAPES_PLUGIN_ID = "plugin-shapes-basic";

/** Registers geometric node types only; transform tools and selection overlays are core built-ins. */
export const basicShapesPlugin: DiagramPlugin = {
  id: BASIC_SHAPES_PLUGIN_ID,
  install(ctx): void {
    for (const nodeType of createBasicShapeNodeTypes()) {
      ctx.nodeRegistry.register(nodeType);
    }
    registerBasicShapeSelectionTools(ctx);
  },
};
