/**
 * Selection_Tool metadata for align / distribute (floating panel).
 * Geometry and commands live in @drwr/core.
 */

import {
  TOOL_CATEGORIES,
  type PluginContext,
  type SelectionToolDefinition,
} from "@drwr/core";

export const ALIGN_DISTRIBUTE_TOOL_ID = "align-distribute";

/** Normative Selection_Tool definition owned by plugin-selection-align. */
export const ALIGN_SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  {
    toolId: ALIGN_DISTRIBUTE_TOOL_ID,
    label: "Align & distribute",
    category: TOOL_CATEGORIES.align,
    isDefaultTool: false,
    applyMode: "selectionAsUnit",
    surfaces: ["floatingPanel"],
    applicability: { minNodeCount: 2, orHasConnectorSideGroup: true },
  },
];

export function registerAlignSelectionTools(ctx: PluginContext): void {
  for (const tool of ALIGN_SELECTION_TOOLS) {
    ctx.toolRegistry.registerSelectionTool(tool);
  }
}