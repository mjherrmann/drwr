import { describe, expect, it } from "vitest";

import { DiagramEngine, TOOL_CATEGORIES } from "@drwr/core";

import { selectionGroupsPlugin } from "./plugin";
import { GROUP_TOOLS_TOOL_ID, GROUP_SELECTION_TOOLS } from "./selectionTools";

describe("plugin-selection-groups selection tools", () => {
  it("registers group-tools with selectionAsUnit floating metadata", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(selectionGroupsPlugin);

    const tool = engine.pluginHost.toolRegistry
      .listSelectionTools()
      .find((entry) => entry.toolId === GROUP_TOOLS_TOOL_ID);

    expect(tool).toEqual(GROUP_SELECTION_TOOLS[0]);
    expect(tool?.category).toBe(TOOL_CATEGORIES.group);
    expect(tool?.applyMode).toBe("selectionAsUnit");
    expect(tool?.surfaces).toEqual(["floatingPanel"]);
    expect(tool?.applicability).toEqual({ minSelectedCount: 1 });
  });
});
