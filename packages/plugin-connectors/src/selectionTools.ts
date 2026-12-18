/**
 * Selection_Tool metadata registered by the connectors plugin.
 */

import {
  TOOL_CATEGORIES,
  type PluginContext,
  type SelectionApplicability,
  type SelectionToolDefinition,
} from "@drwr/core";

const MIN_ONE: SelectionApplicability = { minSelectedCount: 1 };
/** Four connector tools (Type / Head / Tail / Cross) on one 12-col row. */
const QUARTER = 3;

function propertiesPerTarget(
  toolId: string,
  label: string,
  category: SelectionToolDefinition["category"],
  layout: { readonly order: number; readonly columnSpan?: number },
): SelectionToolDefinition {
  return {
    toolId,
    label,
    category,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: MIN_ONE,
    propertiesOrder: layout.order,
    propertiesColumnSpan: layout.columnSpan ?? 12,
  };
}

export const CONNECTOR_SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  propertiesPerTarget("connector-routing", "Type", TOOL_CATEGORIES.connector, {
    order: 10,
    columnSpan: QUARTER,
  }),
  propertiesPerTarget("connector-arrow-end", "Head", TOOL_CATEGORIES.connector, {
    order: 20,
    columnSpan: QUARTER,
  }),
  propertiesPerTarget("connector-arrow-start", "Tail", TOOL_CATEGORIES.connector, {
    order: 30,
    columnSpan: QUARTER,
  }),
  // Document-wide crossing style; UI patches DiagramDefaults only (never connector records).
  propertiesPerTarget("connector-crossing", "Cross", TOOL_CATEGORIES.connector, {
    order: 40,
    columnSpan: QUARTER,
  }),
];

export function registerConnectorSelectionTools(ctx: PluginContext): void {
  for (const tool of CONNECTOR_SELECTION_TOOLS) {
    ctx.toolRegistry.registerSelectionTool(tool);
  }
}
