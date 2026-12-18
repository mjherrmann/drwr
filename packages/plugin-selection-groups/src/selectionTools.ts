/**
 * Selection_Tool metadata for the shared group-tools floating panel.
 * Commands live in @drwr/core; this plugin only registers eligibility metadata.
 */

import {
  TOOL_CATEGORIES,
  type PluginContext,
  type SelectionToolDefinition,
} from "@drwr/core";

export const GROUP_TOOLS_TOOL_ID = "group-tools";

/** Normative Selection_Tool definition owned by plugin-selection-groups. */
export const GROUP_SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  {
    toolId: GROUP_TOOLS_TOOL_ID,
    label: "Group tools",
    category: TOOL_CATEGORIES.group,
    isDefaultTool: false,
    applyMode: "selectionAsUnit",
    surfaces: ["floatingPanel"],
    applicability: {
      minSelectedCount: 1,
    },
  },
];

export function registerGroupSelectionTools(ctx: PluginContext): void {
  for (const tool of GROUP_SELECTION_TOOLS) {
    ctx.toolRegistry.registerSelectionTool(tool);
  }
}
