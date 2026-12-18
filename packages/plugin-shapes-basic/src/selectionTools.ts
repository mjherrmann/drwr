/**
 * Selection_Tool metadata registered by the basic shapes plugin.
 * Property 1: eligibility is categories + registerSelectionTool only — no type↔tool-id map.
 */

import {
  TOOL_CATEGORIES,
  type PluginContext,
  type SelectionApplicability,
  type SelectionToolDefinition,
} from "@drwr/core";

const MIN_ONE: SelectionApplicability = { minSelectedCount: 1 };

const FULL = 12;

function propertiesPerTarget(
  toolId: string,
  label: string,
  category: SelectionToolDefinition["category"],
  layout: {
    readonly order: number;
    readonly columnSpan?: number;
    readonly applicability?: SelectionApplicability;
  },
): SelectionToolDefinition {
  return {
    toolId,
    label,
    category,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: layout.applicability ?? MIN_ONE,
    propertiesOrder: layout.order,
    propertiesColumnSpan: layout.columnSpan ?? FULL,
  };
}

/** Normative + migration Selection_Tool definitions owned by shapes-basic / product. */
export const BASIC_SHAPE_SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  propertiesPerTarget("style-fill", "Fill", TOOL_CATEGORIES.style, { order: 10 }),
  propertiesPerTarget("style-stroke", "Stroke", TOOL_CATEGORIES.style, { order: 20 }),
  propertiesPerTarget("label-text", "Text", TOOL_CATEGORIES.label, {
    order: 10,
    applicability: { minSelectedCount: 1, maxSelectedCount: 1 },
  }),
  propertiesPerTarget("label-font", "Font", TOOL_CATEGORIES.label, {
    order: 15,
  }),
  propertiesPerTarget("label-paint", "Colour", TOOL_CATEGORIES.label, {
    order: 20,
  }),
  {
    toolId: "diagram-defaults",
    label: "Document defaults",
    category: TOOL_CATEGORIES.diagramDefaults,
    isDefaultTool: true,
    surfaces: ["propertiesPanel"],
  },
];

export function registerBasicShapeSelectionTools(ctx: PluginContext): void {
  for (const tool of BASIC_SHAPE_SELECTION_TOOLS) {
    ctx.toolRegistry.registerSelectionTool(tool);
  }
}
