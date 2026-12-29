import { describe, expect, it, vi } from "vitest";

import { PluginHost } from "./PluginHost";
import { DefaultConnectorRegistry } from "./ConnectorRegistry";
import { DefaultNodeRegistry } from "./NodeRegistry";
import { DefaultToolRegistry } from "./ToolRegistry";
import { PAN_TOOL_ID, SELECT_TOOL_ID } from "./builtinTools";
import { MARQUEE_SELECT_TOOL_ID } from "../tools/MarqueeSelectTool";
import { MOVE_NODE_TOOL_ID } from "../tools/MoveNodeTool";
import { RESIZE_HANDLE_TOOL_ID } from "../tools/ResizeHandleTool";
import { ROTATION_HANDLE_TOOL_ID } from "../tools/RotationHandleTool";
import type {
  ConnectorTypeDefinition,
  DiagramPlugin,
  NodeTypeDefinition,
} from "./types";
import { DiagramEngine } from "../engine";
import { asNodeId, type NodeRecord } from "../types";

function nodeType(typeId = "test.node"): NodeTypeDefinition {
  return {
    typeId,
    createDefault: (): NodeRecord => ({
      id: asNodeId("x"),
      type: typeId,
      bounds: { x: 0, y: 0, width: 10, height: 10 },
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      zIndex: 0,
      style: { fill: "#fff", stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", fillOpacity: 1, strokeOpacity: 1 },
      label: { text: "", align: "center", verticalAlign: "middle" },
    }),
    getPorts: () => [],
    renderers: {
      svg: { drawLocal: () => {} },
      canvas2d: { drawLocal: () => {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

function connectorType(typeId = "test.connector"): ConnectorTypeDefinition {
  return {
    typeId,
    computePath: () => ({ svgPath: "", points: [] }),
    renderers: {
      svg: { drawPath: () => {} },
      canvas2d: { drawPath: () => {} },
      json: { serialize: () => ({}), deserialize: () => ({}) },
    },
  };
}

describe("PluginHost tools", () => {
  it("registers built-in select and pan tools by default", () => {
    const host = new PluginHost();
    expect(host.toolRegistry.has(SELECT_TOOL_ID)).toBe(true);
    expect(host.toolRegistry.has(PAN_TOOL_ID)).toBe(true);
    expect(host.toolRegistry.getActiveToolId()).toBe(SELECT_TOOL_ID);
  });

  it("registers move/resize/rotation tools and selection overlays when builtins are enabled (Property 6)", () => {
    const host = new PluginHost();
    expect(host.toolRegistry.has(MARQUEE_SELECT_TOOL_ID)).toBe(true);
    expect(host.toolRegistry.has(MOVE_NODE_TOOL_ID)).toBe(true);
    expect(host.toolRegistry.has(RESIZE_HANDLE_TOOL_ID)).toBe(true);
    expect(host.toolRegistry.has(ROTATION_HANDLE_TOOL_ID)).toBe(true);
    expect(host.getSelectionOverlayRenderers().length).toBeGreaterThanOrEqual(2);
  });

  it("can skip built-in tool registration", () => {
    const host = new PluginHost({ registerBuiltinTools: false });
    expect(host.toolRegistry.has(SELECT_TOOL_ID)).toBe(false);
    expect(host.toolRegistry.getActiveToolId()).toBeNull();
    expect(host.getSelectionOverlayRenderers()).toHaveLength(0);
  });

  it("wires the engine event bus into the default tool registry", () => {
    const engine = new DiagramEngine();
    const changed = vi.fn();
    engine.eventBus.on("tool:changed", changed);

    engine.pluginHost.toolRegistry.setActiveToolId(PAN_TOOL_ID);

    expect(changed).toHaveBeenCalledWith({ toolId: PAN_TOOL_ID });
  });
});

describe("PluginHost plugin installation", () => {
  it("throws when no engine is attached", () => {
    const host = new PluginHost();
    const plugin: DiagramPlugin = { id: "p1", install: () => {} };
    expect(() => host.register(plugin)).toThrow(/no engine/);
  });

  it("installs a plugin and threads a PluginContext", () => {
    const engine = new DiagramEngine();
    let installedTypeId = "";
    const plugin: DiagramPlugin = {
      id: "shapes",
      install(ctx) {
        ctx.nodeRegistry.register(nodeType());
        installedTypeId = "test.node";
      },
    };
    engine.registerPlugin(plugin);
    expect(installedTypeId).toBe("test.node");
    expect(engine.pluginHost.nodeRegistry.has("test.node")).toBe(true);
  });

  it("exposes uiRegistry, selectionToolUiRegistry, and contextMenuRegistry on PluginContext", () => {
    const engine = new DiagramEngine();
    let sawUi = false;
    let sawSelectionUi = false;
    let sawContextMenu = false;
    let sawFileMenu = false;
    const plugin: DiagramPlugin = {
      id: "ui-regs",
      install(ctx) {
        sawUi = ctx.uiRegistry === engine.pluginHost.uiRegistry;
        sawSelectionUi =
          ctx.selectionToolUiRegistry === engine.pluginHost.selectionToolUiRegistry;
        sawContextMenu =
          ctx.contextMenuRegistry === engine.pluginHost.contextMenuRegistry;
        sawFileMenu = ctx.fileMenuRegistry === engine.pluginHost.fileMenuRegistry;
        ctx.uiRegistry.register({
          id: "test.chrome",
          slot: "canvas.chrome",
          component: null,
        });
        ctx.contextMenuRegistry.register({
          id: "test.tab-menu",
          menus: ["documentTab"],
          resolve: () => [{ id: "x", label: "X", run: () => {} }],
        });
      },
    };
    engine.registerPlugin(plugin);
    expect(sawUi).toBe(true);
    expect(sawSelectionUi).toBe(true);
    expect(sawContextMenu).toBe(true);
    expect(sawFileMenu).toBe(true);
    expect(engine.pluginHost.uiRegistry.list("canvas.chrome")).toHaveLength(1);
    expect(engine.pluginHost.contextMenuRegistry.list("documentTab")).toHaveLength(1);
  });

  it("rejects a duplicate plugin id", () => {
    const engine = new DiagramEngine();
    const plugin: DiagramPlugin = { id: "dup", install: () => {} };
    engine.registerPlugin(plugin);
    expect(() => engine.registerPlugin({ id: "dup", install: () => {} })).toThrow(/already installed/);
  });
});

describe("NodeRegistry", () => {
  it("rejects duplicate type ids", () => {
    const reg = new DefaultNodeRegistry();
    reg.register(nodeType());
    expect(() => reg.register(nodeType())).toThrow(/already registered/);
  });

  it("exposes palette items and ports", () => {
    const reg = new DefaultNodeRegistry();
    reg.register({ ...nodeType(), palette: { typeId: "test.node", label: "N", category: "c" } });
    expect(reg.getPaletteItems()).toHaveLength(1);
  });
});

describe("ConnectorRegistry", () => {
  it("registers and rejects duplicates", () => {
    const reg = new DefaultConnectorRegistry();
    reg.register(connectorType());
    expect(reg.has("test.connector")).toBe(true);
    expect(() => reg.register(connectorType())).toThrow(/already registered/);
  });
});

describe("ToolRegistry", () => {
  it("tracks the active tool and rejects unknown activation", () => {
    const reg = new DefaultToolRegistry();
    reg.register({ id: "a" });
    reg.register({ id: "b" });
    expect(reg.getActiveToolId()).toBe("a");
    reg.setActiveToolId("b");
    expect(reg.getActiveToolId()).toBe("b");
    expect(() => reg.setActiveToolId("z")).toThrow(/no tool/);
  });
});
