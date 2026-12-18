/**
 * Register connector Selection_Tool PropertiesPanel bindings.
 */

import type { SelectionToolUiRegistry } from "@drwr/core";

import {
  ConnectorArrowEndTool,
  ConnectorArrowStartTool,
  ConnectorCrossingTool,
  ConnectorRoutingTool,
} from "./connectorPropertyTools";

export function registerConnectorSelectionToolUi(
  uiRegistry: SelectionToolUiRegistry,
): void {
  uiRegistry.register({
    toolId: "connector-arrow-start",
    PropertiesPanel: ConnectorArrowStartTool,
  });
  uiRegistry.register({
    toolId: "connector-arrow-end",
    PropertiesPanel: ConnectorArrowEndTool,
  });
  uiRegistry.register({
    toolId: "connector-routing",
    PropertiesPanel: ConnectorRoutingTool,
  });
  uiRegistry.register({
    toolId: "connector-crossing",
    PropertiesPanel: ConnectorCrossingTool,
  });
}
