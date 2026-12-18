// @vitest-environment jsdom
/**
 * Bootstrap smoke: after plugins + UI bindings, resolve Applicable_Tools for
 * representative selections without app type-ID allowlists.
 */
import { describe, expect, it } from "vitest";

import {
  DiagramEngine,
  asNodeId,
  createNodeRecord,
  resolveApplicableSelectionTools,
  TOOL_CATEGORIES,
} from "@drwr/core";
import { connectorsPlugin, DEFAULT_CONNECTOR_TYPE_ID } from "@drwr/plugin-connectors";
import { selectionAlignPlugin } from "@drwr/plugin-selection-align";
import { selectionGroupsPlugin } from "@drwr/plugin-selection-groups";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { contentShapesPlugin, CODE_BLOCK_TYPE_ID } from "@drwr/plugin-shapes-content";

import { installSelectionToolUi } from "../selectionTools/installSelectionToolUi";
import { PropertiesPanel } from "../components/PropertiesPanel";

function bootstrapEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(contentShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  engine.registerPlugin(selectionGroupsPlugin);
  engine.registerPlugin(selectionAlignPlugin);
  installSelectionToolUi(
    engine.pluginHost.selectionToolUiRegistry,
    engine.pluginHost.toolRegistry,
  );
  return engine;
}

describe("selection tool bootstrap smoke (10.1)", () => {
  it("resolves tools for empty / single / multi / mixed without host allowlists", () => {
    const engine = bootstrapEngine();
    const selectionTools = engine.pluginHost.toolRegistry.listSelectionTools();

    const empty = resolveApplicableSelectionTools({
      selection: { nodeIds: [], connectorIds: [], groupIds: [] },
      document: engine.documentStore.getDocument(),
      nodeRegistry: engine.pluginHost.nodeRegistry,
      connectorRegistry: engine.pluginHost.connectorRegistry,
      selectionTools,
    });
    expect(empty.applicableTools).toEqual([]);
    expect(
      engine.pluginHost.toolRegistry.listDefaultTools().some((t) => t.toolId === "diagram-defaults"),
    ).toBe(true);
    // Document defaults UI binds to PropertiesPanel (RHS floating dock).
    expect(
      engine.pluginHost.selectionToolUiRegistry.get("diagram-defaults")?.PropertiesPanel,
    ).toBeDefined();

    const squareId = asNodeId("sq");
    const circleId = asNodeId("ci");
    const rectId = asNodeId("rect");
    const codeId = asNodeId("code");
    engine.documentStore.addNode(
      createNodeRecord({
        id: squareId,
        type: "square",
        bounds: { x: 0, y: 0, width: 40, height: 40 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: circleId,
        type: "circle",
        bounds: { x: 50, y: 50, width: 40, height: 40 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: rectId,
        type: "rectangle",
        bounds: { x: 50, y: 0, width: 80, height: 60 },
      }),
    );
    engine.documentStore.addNode(
      createNodeRecord({
        id: codeId,
        type: CODE_BLOCK_TYPE_ID,
        bounds: { x: 150, y: 0, width: 120, height: 80 },
      }),
    );
    const connectorId = engine.documentStore.createConnectorId();
    engine.documentStore.addConnector({
      id: connectorId,
      type: DEFAULT_CONNECTOR_TYPE_ID,
      source: { kind: "port" as const, nodeId: squareId, portId: "e" },
      target: { kind: "port" as const, nodeId: rectId, portId: "w" },
      routing: "straight",
      waypoints: [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
    });

    const resolve = (
      selection: {
        nodeIds: ReturnType<typeof asNodeId>[];
        connectorIds: typeof connectorId[];
        groupIds: [];
      },
    ) =>
      resolveApplicableSelectionTools({
        selection,
        document: engine.documentStore.getDocument(),
        nodeRegistry: engine.pluginHost.nodeRegistry,
        connectorRegistry: engine.pluginHost.connectorRegistry,
        selectionTools,
      });

    const single = resolve({ nodeIds: [circleId], connectorIds: [], groupIds: [] });
    expect(single.applicableCategories.has(TOOL_CATEGORIES.style)).toBe(true);
    expect(single.applicableCategories.has(TOOL_CATEGORIES.cornerRadius)).toBe(false);
    expect(single.applicableTools.some((t) => t.toolId === "style-fill")).toBe(true);

    const multi = resolve({ nodeIds: [squareId, rectId], connectorIds: [], groupIds: [] });
    // cornerRadius category still from types (Stroke UI uses it for eligibility).
    expect(multi.applicableCategories.has(TOOL_CATEGORIES.cornerRadius)).toBe(true);
    expect(multi.applicableTools.some((t) => t.toolId === "style-stroke")).toBe(true);
    expect(multi.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(true);
    expect(multi.applicableTools.some((t) => t.toolId === "group-tools")).toBe(true);

    const mixedTypes = resolve({ nodeIds: [squareId, codeId], connectorIds: [], groupIds: [] });
    // Union: square has style; code-block does not — style still in union.
    expect(mixedTypes.applicableCategories.has(TOOL_CATEGORIES.style)).toBe(true);
    expect(mixedTypes.applicableCategories.has(TOOL_CATEGORIES.label)).toBe(true);

    const mixedSel = resolve({ nodeIds: [squareId, rectId], connectorIds: [connectorId], groupIds: [] });
    expect(mixedSel.applicableCategories.has(TOOL_CATEGORIES.connector)).toBe(true);
    expect(mixedSel.applicableCategories.has(TOOL_CATEGORIES.align)).toBe(true);
    expect(mixedSel.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(true);

    expect(engine.pluginHost.selectionToolUiRegistry.get("align-distribute")?.FloatingPanel).toBeDefined();
    expect(engine.pluginHost.selectionToolUiRegistry.get("group-tools")?.FloatingPanel).toBeDefined();
    expect(engine.pluginHost.selectionToolUiRegistry.get("style-fill")?.PropertiesPanel).toBeDefined();
  });

  it("Properties_Host is a thin binding host (no type-ID allowlist export)", () => {
    expect(PropertiesPanel.name).toBe("PropertiesPanel");
    expect(Object.keys(PropertiesPanel as object)).not.toContain("CORNER_RADIUS_TYPE_IDS");
  });
});
