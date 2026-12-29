import { describe, expect, it, vi } from "vitest";

import { DefaultToolRegistry } from "./ToolRegistry";
import { DiagramEventBus } from "../events";
import { TOOL_CATEGORIES, type CanvasTool, type SelectionToolDefinition } from "./types";

function tool(id: string): CanvasTool {
  return { id };
}

function selectionTool(
  overrides: Partial<SelectionToolDefinition> & Pick<SelectionToolDefinition, "toolId" | "label">,
): SelectionToolDefinition {
  const isDefault = overrides.isDefaultTool === true;
  return {
    category: TOOL_CATEGORIES.style,
    isDefaultTool: false,
    surfaces: ["propertiesPanel"],
    ...(isDefault
      ? {}
      : {
          applyMode: "perTarget" as const,
          applicability: { minSelectedCount: 1 },
        }),
    ...overrides,
  };
}

describe("DefaultToolRegistry tool:changed emission", () => {
  it("tryGetActiveToolId is null until a tool is registered", () => {
    const registry = new DefaultToolRegistry();
    expect(registry.tryGetActiveToolId()).toBeNull();
    expect(() => registry.getActiveToolId()).toThrow(/no tools are registered/);
    registry.register(tool("select"));
    expect(registry.tryGetActiveToolId()).toBe("select");
  });

  it("emits tool:changed with the new toolId on an actual switch", () => {
    const bus = new DiagramEventBus();
    const registry = new DefaultToolRegistry();
    registry.attachEventBus(bus);
    registry.register(tool("select"));
    registry.register(tool("connect"));

    const changed = vi.fn();
    bus.on("tool:changed", changed);

    registry.setActiveToolId("connect");

    expect(changed).toHaveBeenCalledTimes(1);
    expect(changed).toHaveBeenCalledWith({ toolId: "connect" });
    expect(registry.getActiveToolId()).toBe("connect");
  });

  it("does not emit tool:changed when the active id is unchanged", () => {
    const bus = new DiagramEventBus();
    const registry = new DefaultToolRegistry();
    registry.attachEventBus(bus);
    registry.register(tool("select"));

    const changed = vi.fn();
    bus.on("tool:changed", changed);

    registry.setActiveToolId("select");

    expect(changed).not.toHaveBeenCalled();
  });

  it("does not throw when no event bus is attached", () => {
    const registry = new DefaultToolRegistry();
    registry.register(tool("select"));
    registry.register(tool("connect"));

    expect(() => registry.setActiveToolId("connect")).not.toThrow();
    expect(registry.getActiveToolId()).toBe("connect");
  });

  it("throws when activating an unregistered tool", () => {
    const registry = new DefaultToolRegistry();
    registry.register(tool("select"));
    expect(() => registry.setActiveToolId("nope")).toThrow(/no tool with this id/);
  });
});

describe("DefaultToolRegistry selection tools", () => {
  it("registers non-default and default tools and lists them separately", () => {
    const registry = new DefaultToolRegistry();
    registry.registerSelectionTool(
      selectionTool({ toolId: "style-fill", label: "Fill" }),
    );
    registry.registerSelectionTool(
      selectionTool({
        toolId: "diagram-defaults",
        label: "Document defaults",
        category: TOOL_CATEGORIES.diagramDefaults,
        isDefaultTool: true,
      }),
    );

    expect(registry.hasSelectionTool("style-fill")).toBe(true);
    expect(registry.getSelectionTool("style-fill")?.label).toBe("Fill");
    expect(registry.listSelectionTools().map((t) => t.toolId)).toEqual(["style-fill"]);
    expect(registry.listDefaultTools().map((t) => t.toolId)).toEqual(["diagram-defaults"]);
  });

  it("Property 10: duplicate selection toolId rejects", () => {
    const registry = new DefaultToolRegistry();
    registry.registerSelectionTool(selectionTool({ toolId: "style-fill", label: "Fill" }));
    expect(() =>
      registry.registerSelectionTool(selectionTool({ toolId: "style-fill", label: "Fill 2" })),
    ).toThrow(/already registered/);
  });

  it("rejects empty label", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool(selectionTool({ toolId: "x", label: "   " })),
    ).toThrow(/label must be non-empty/);
  });

  it("rejects empty surfaces", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool(
        selectionTool({ toolId: "x", label: "X", surfaces: [] }),
      ),
    ).toThrow(/surfaces must be non-empty/);
  });

  it("rejects non-default missing applyMode", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool({
        toolId: "x",
        label: "X",
        category: TOOL_CATEGORIES.style,
        isDefaultTool: false,
        surfaces: ["propertiesPanel"],
        applicability: { minSelectedCount: 1 },
      }),
    ).toThrow(/require applyMode/);
  });

  it("rejects non-default missing applicability", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool({
        toolId: "x",
        label: "X",
        category: TOOL_CATEGORIES.style,
        isDefaultTool: false,
        applyMode: "perTarget",
        surfaces: ["propertiesPanel"],
      }),
    ).toThrow(/require applicability/);
  });

  it("rejects default tool with selection-executing applyMode", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool({
        toolId: "diagram-defaults",
        label: "Defaults",
        category: TOOL_CATEGORIES.diagramDefaults,
        isDefaultTool: true,
        applyMode: "perTarget",
        surfaces: ["propertiesPanel"],
      }),
    ).toThrow(/selection-executing applyMode/);
  });

  it("rejects canvasTool surface without canvasToolId", () => {
    const registry = new DefaultToolRegistry();
    expect(() =>
      registry.registerSelectionTool(
        selectionTool({
          toolId: "x",
          label: "X",
          surfaces: ["canvasTool"],
        }),
      ),
    ).toThrow(/requires canvasToolId/);
  });
});
