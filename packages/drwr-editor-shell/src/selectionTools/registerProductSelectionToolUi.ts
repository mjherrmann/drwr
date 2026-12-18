/**
 * Register product-owned Selection_Tool UI bindings (selection panel / align floating panels).
 * Document defaults bind via registerBasicShapeSelectionToolUi (RHS dock).
 */

import type { SelectionToolUiRegistry } from "@drwr/core";
import { ALIGN_DISTRIBUTE_TOOL_ID } from "@drwr/plugin-selection-align";
import { GROUP_TOOLS_TOOL_ID } from "@drwr/plugin-selection-groups";

import { AlignDistributeTool } from "./AlignDistributeTool";
import { SelectionPanel } from "./SelectionPanel";

export function registerAlignDistributeToolUi(
  uiRegistry: SelectionToolUiRegistry,
): void {
  uiRegistry.register({
    toolId: ALIGN_DISTRIBUTE_TOOL_ID,
    FloatingPanel: AlignDistributeTool,
  });
}

export function registerGroupToolsPanelUi(
  uiRegistry: SelectionToolUiRegistry,
): void {
  uiRegistry.register({
    toolId: GROUP_TOOLS_TOOL_ID,
    FloatingPanel: SelectionPanel,
  });
}
