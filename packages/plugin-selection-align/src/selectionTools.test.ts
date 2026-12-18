import { describe, expect, it } from "vitest";

import { DiagramEngine } from "@drwr/core";

import { selectionAlignPlugin } from "./plugin";
import { ALIGN_DISTRIBUTE_TOOL_ID } from "./selectionTools";

describe("plugin-selection-align selection tools", () => {
  it("registers align-distribute floating metadata", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(selectionAlignPlugin);
    const tool = engine.pluginHost.toolRegistry.getSelectionTool(ALIGN_DISTRIBUTE_TOOL_ID);
    expect(tool?.surfaces).toContain("floatingPanel");
    expect(tool?.applyMode).toBe("selectionAsUnit");
  });
});