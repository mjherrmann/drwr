/**
 * Product bootstrap: bind Selection_Tool / Default_Tool React UIs
 * into the engine selectionToolUiRegistry (when the tool is registered).
 */

import type { SelectionToolUiRegistry, ToolRegistry } from "@drwr/core";
import { ALIGN_DISTRIBUTE_TOOL_ID } from "@drwr/plugin-selection-align";
import { GROUP_TOOLS_TOOL_ID } from "@drwr/plugin-selection-groups";

import { registerBasicShapeSelectionToolUi } from "./registerBasicShapeSelectionToolUi";
import { registerConnectorSelectionToolUi } from "./registerConnectorSelectionToolUi";
import {
  registerAlignDistributeToolUi,
  registerGroupToolsPanelUi,
} from "./registerProductSelectionToolUi";

function registerAll(
  registry: SelectionToolUiRegistry,
  toolRegistry: ToolRegistry,
): void {
  registerBasicShapeSelectionToolUi(registry);
  registerConnectorSelectionToolUi(registry);
  if (toolRegistry.hasSelectionTool(ALIGN_DISTRIBUTE_TOOL_ID)) {
    registerAlignDistributeToolUi(registry);
  }
  if (toolRegistry.hasSelectionTool(GROUP_TOOLS_TOOL_ID)) {
    registerGroupToolsPanelUi(registry);
  }
}

/** Idempotent UI registry install for the given host registry. */
export function installSelectionToolUi(
  registry: SelectionToolUiRegistry,
  toolRegistry: ToolRegistry,
): void {
  if (registry.get("diagram-defaults") !== undefined) return;
  registerAll(registry, toolRegistry);
}