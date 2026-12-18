/**
 * Selection tool registration smoke (Property 1 — categories + registerSelectionTool only).
 */

import { describe, expect, it } from "vitest";

import { DiagramEngine, TOOL_CATEGORIES } from "@drwr/core";

import { basicShapesPlugin } from "./plugin";
import { BASIC_SHAPE_SELECTION_TOOLS } from "./selectionTools";

describe("basicShapesPlugin selection tools", () => {
  it("registers Selection_Tools keyed by toolId with no type↔tool-id registry", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(basicShapesPlugin);

    for (const tool of BASIC_SHAPE_SELECTION_TOOLS) {
      expect(engine.pluginHost.toolRegistry.hasSelectionTool(tool.toolId)).toBe(true);
    }

    const rect = engine.pluginHost.nodeRegistry.get("rectangle");
    expect(rect?.supportedToolCategories).toContain(TOOL_CATEGORIES.cornerRadius);
    expect(rect?.supportedToolCategories).toContain(TOOL_CATEGORIES.style);

    const circle = engine.pluginHost.nodeRegistry.get("circle");
    expect(circle?.supportedToolCategories).not.toContain(TOOL_CATEGORIES.cornerRadius);
    expect(circle?.supportedToolCategories).toContain(TOOL_CATEGORIES.align);

    // No dedicated type→toolId map on the registry — only selection tools + type categories.
    expect(
      "typeToolIds" in engine.pluginHost.toolRegistry ||
        "toolsByTypeId" in engine.pluginHost.toolRegistry,
    ).toBe(false);
  });
});
