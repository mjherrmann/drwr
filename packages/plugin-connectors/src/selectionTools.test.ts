/**
 * Connector Selection_Tool registration smoke.
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine, TOOL_CATEGORIES } from "@drwr/core";

import { connectorsPlugin } from "./plugin";
import { CONNECTOR_SELECTION_TOOLS } from "./selectionTools";

describe("connectorsPlugin selection tools", () => {
  it("registers connector Selection_Tools and type categories", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(connectorsPlugin);

    for (const tool of CONNECTOR_SELECTION_TOOLS) {
      expect(engine.pluginHost.toolRegistry.hasSelectionTool(tool.toolId)).toBe(true);
    }

    const def = engine.pluginHost.connectorRegistry.get("default");
    expect(def?.supportedToolCategories).toEqual([
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.connector,
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.align,
      TOOL_CATEGORIES.group,
    ]);
  });
});
