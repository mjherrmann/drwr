import { describe, expect, it } from "vitest";

import { DefaultConnectorRegistry } from "../plugins/ConnectorRegistry";
import { DefaultNodeRegistry } from "../plugins/NodeRegistry";
import {
  TOOL_CATEGORIES,
  type ConnectorTypeDefinition,
  type NodeTypeDefinition,
  type SelectionToolDefinition,
  type ToolCategoryId,
} from "../plugins/types";
import { createEmptyDocument, createNodeRecord } from "../store/factories";
import {
  asConnectorId,
  asNodeId,
  type ConnectorRecord,
  type DiagramDocument,
} from "../types";
import {
  eligibleTargetsForCategory,
  resolveApplicableSelectionTools,
  selectionMatchesApplicability,
  supportedCategoriesForType,
  unionCategories,
} from "./resolveApplicableTools";

const NODE_TRIAD = {
  svg: { drawLocal: () => {} },
  canvas2d: { drawLocal: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

const CONNECTOR_TRIAD = {
  svg: { drawPath: () => {} },
  canvas2d: { drawPath: () => {} },
  json: { serialize: () => ({}), deserialize: () => ({}) },
};

function nodeDef(
  typeId: string,
  categories?: readonly ToolCategoryId[],
): NodeTypeDefinition {
  return {
    typeId,
    createDefault: (): ReturnType<typeof createNodeRecord> =>
      createNodeRecord({
        id: asNodeId("n"),
        type: typeId,
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    getPorts: () => [],
    renderers: NODE_TRIAD,
    ...(categories !== undefined ? { supportedToolCategories: categories } : {}),
  };
}

function connectorDef(
  typeId: string,
  categories?: readonly ToolCategoryId[],
): ConnectorTypeDefinition {
  return {
    typeId,
    computePath: () => ({ svgPath: "", points: [] }),
    createDefault: (): ConnectorRecord => ({
      id: asConnectorId("c"),
      type: typeId,
      source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "p" },
      target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "p" },
      routing: "straight",
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, opacity: 1, strokeDasharray: "solid" },
      waypoints: [],
    }),
    renderers: CONNECTOR_TRIAD,
    ...(categories !== undefined ? { supportedToolCategories: categories } : {}),
  };
}

function tool(
  toolId: string,
  category: ToolCategoryId,
  applicability: SelectionToolDefinition["applicability"] = { minSelectedCount: 1 },
  extras: Partial<SelectionToolDefinition> = {},
): SelectionToolDefinition {
  return {
    toolId,
    label: toolId,
    category,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability,
    ...extras,
  };
}

function setupRegistries() {
  const nodeRegistry = new DefaultNodeRegistry();
  nodeRegistry.register(
    nodeDef("rect", [
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.cornerRadius,
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.align,
    ]),
  );
  nodeRegistry.register(
    nodeDef("circle", [TOOL_CATEGORIES.style, TOOL_CATEGORIES.label, TOOL_CATEGORIES.align]),
  );
  nodeRegistry.register(nodeDef("code", [TOOL_CATEGORIES.label, TOOL_CATEGORIES.align]));
  nodeRegistry.register(nodeDef("bare")); // no categories

  const connectorRegistry = new DefaultConnectorRegistry();
  connectorRegistry.register(
    connectorDef("default", [
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.connector,
      TOOL_CATEGORIES.label,
    ]),
  );

  return { nodeRegistry, connectorRegistry };
}

function makeDoc(
  nodes: DiagramDocument["nodes"],
  connectors: DiagramDocument["connectors"] = [],
): DiagramDocument {
  return { ...createEmptyDocument(), nodes, connectors };
}

function makeNode(id: string, type: string) {
  return createNodeRecord({
    id: asNodeId(id),
    type,
    bounds: { x: 0, y: 0, width: 40, height: 40 },
  });
}

function makeConnector(id: string, type = "default"): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type,
    source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "p" },
    target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "p" },
    routing: "straight",
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 1, opacity: 1, strokeDasharray: "solid" },
    waypoints: [],
  };
}

const SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  tool("style-fill", TOOL_CATEGORIES.style),
  tool("style-stroke", TOOL_CATEGORIES.style),
  tool("corner-radius", TOOL_CATEGORIES.cornerRadius),
  tool("label-text", TOOL_CATEGORIES.label),
  tool("connector-routing", TOOL_CATEGORIES.connector),
  tool("align-distribute", TOOL_CATEGORIES.align, { minNodeCount: 2, orHasConnectorSideGroup: true }, {
    applyMode: "selectionAsUnit",
    surfaces: ["floatingPanel"],
  }),
  tool("orphan-tool", "orphan" as ToolCategoryId),
  {
    toolId: "diagram-defaults",
    label: "Defaults",
    category: TOOL_CATEGORIES.diagramDefaults,
    isDefaultTool: true,
    surfaces: ["propertiesPanel"],
  },
  // Inactive category: no type declares "diagramDefaults" in selection tools filter path
  tool("inactive-only", TOOL_CATEGORIES.diagramDefaults),
];

describe("supportedCategoriesForType", () => {
  it("returns empty set when definition or categories are missing", () => {
    expect(supportedCategoriesForType(undefined).size).toBe(0);
    expect(supportedCategoriesForType(nodeDef("x")).size).toBe(0);
  });

  it("returns the declared categories", () => {
    const cats = supportedCategoriesForType(
      nodeDef("r", [TOOL_CATEGORIES.style, TOOL_CATEGORIES.label]),
    );
    expect([...cats].sort()).toEqual(["label", "style"]);
  });
});

describe("unionCategories", () => {
  it("unions category sets", () => {
    const union = unionCategories([
      new Set([TOOL_CATEGORIES.style]),
      new Set([TOOL_CATEGORIES.label, TOOL_CATEGORIES.style]),
    ]);
    expect(union).toEqual(new Set([TOOL_CATEGORIES.style, TOOL_CATEGORIES.label]));
  });
});

describe("selectionMatchesApplicability", () => {
  const empty = { nodeIds: [], connectorIds: [], groupIds: [] };
  const oneNode = { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] };
  const twoNodes = { nodeIds: [asNodeId("n1"), asNodeId("n2")], connectorIds: [], groupIds: [] };
  const oneConnector = { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] };
  const mixed = {
    nodeIds: [asNodeId("n1")],
    connectorIds: [asConnectorId("c1")], groupIds: []
  };

  it("rejects empty selection when no counts allow it", () => {
    expect(selectionMatchesApplicability(empty, {})).toBe(false);
    expect(selectionMatchesApplicability(empty, { minSelectedCount: 1 })).toBe(false);
  });

  it("enforces min/max selected count", () => {
    expect(selectionMatchesApplicability(oneNode, { minSelectedCount: 1 })).toBe(true);
    expect(selectionMatchesApplicability(oneNode, { minSelectedCount: 2 })).toBe(false);
    expect(selectionMatchesApplicability(twoNodes, { maxSelectedCount: 1 })).toBe(false);
  });

  it("enforces minNodeCount / minConnectorCount", () => {
    expect(selectionMatchesApplicability(oneNode, { minNodeCount: 2 })).toBe(false);
    expect(selectionMatchesApplicability(twoNodes, { minNodeCount: 2 })).toBe(true);
    expect(selectionMatchesApplicability(oneConnector, { minConnectorCount: 1 })).toBe(true);
    expect(selectionMatchesApplicability(oneNode, { minConnectorCount: 1 })).toBe(false);
  });

  it("enforces allowedTargetKinds matrix", () => {
    expect(
      selectionMatchesApplicability(oneNode, { allowedTargetKinds: ["nodes"] }),
    ).toBe(true);
    expect(
      selectionMatchesApplicability(oneConnector, { allowedTargetKinds: ["nodes"] }),
    ).toBe(false);
    expect(
      selectionMatchesApplicability(mixed, { allowedTargetKinds: ["mixed"] }),
    ).toBe(true);
    expect(
      selectionMatchesApplicability(oneNode, { allowedTargetKinds: ["mixed"] }),
    ).toBe(false);
  });

  it("ORs orHasConnectorSideGroup with count match when connectors are provided", () => {
    const connectors = [
      {
        id: asConnectorId("c1"),
        type: "default",
        source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "p:n:0.2" },
        target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "p:s:0.5" },
        routing: "straight" as const,
        zIndex: 0,
        style: { stroke: "#000", strokeWidth: 1, opacity: 1, strokeDasharray: "solid" as const },
        waypoints: [],
      },
    ];

    expect(
      selectionMatchesApplicability(twoNodes, {
        minNodeCount: 2,
        orHasConnectorSideGroup: true,
      }),
    ).toBe(true);

    expect(
      selectionMatchesApplicability(
        oneConnector,
        { minNodeCount: 2, orHasConnectorSideGroup: true },
        { connectors },
      ),
    ).toBe(true);

    expect(
      selectionMatchesApplicability(oneConnector, {
        minNodeCount: 2,
        orHasConnectorSideGroup: true,
      }),
    ).toBe(false);

    expect(
      selectionMatchesApplicability(
        oneConnector,
        { minNodeCount: 2, orHasConnectorSideGroup: true },
        {
          connectors: [
            {
              ...connectors[0]!,
              source: { kind: "port" as const, nodeId: asNodeId("n1") },
              target: { kind: "port" as const, nodeId: asNodeId("n2") },
            },
          ],
        },
      ),
    ).toBe(false);
  });
});

describe("eligibleTargetsForCategory", () => {
  it("excludes selected ids whose types omit the category", () => {
    const { nodeRegistry, connectorRegistry } = setupRegistries();
    const document = makeDoc(
      [makeNode("n1", "rect"), makeNode("n2", "circle"), makeNode("n3", "code")],
      [makeConnector("c1")],
    );
    const selection = {
      nodeIds: [asNodeId("n1"), asNodeId("n2"), asNodeId("n3")],
      connectorIds: [asConnectorId("c1")], groupIds: []
    };

    const corner = eligibleTargetsForCategory(
      selection,
      document,
      nodeRegistry,
      connectorRegistry,
      TOOL_CATEGORIES.cornerRadius,
    );
    expect(corner.nodeIds).toEqual([asNodeId("n1")]);
    expect(corner.connectorIds).toEqual([]);

    const style = eligibleTargetsForCategory(
      selection,
      document,
      nodeRegistry,
      connectorRegistry,
      TOOL_CATEGORIES.style,
    );
    expect(style.nodeIds).toEqual([asNodeId("n1"), asNodeId("n2")]);
    expect(style.connectorIds).toEqual([asConnectorId("c1")]);
  });
});

describe("resolveApplicableSelectionTools", () => {
  const { nodeRegistry, connectorRegistry } = setupRegistries();

  it("returns no applicable tools for empty selection", () => {
    const result = resolveApplicableSelectionTools({
      selection: { nodeIds: [], connectorIds: [], groupIds: [] },
      document: makeDoc([]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(result.applicableTools).toEqual([]);
    expect(result.applicableCategories.size).toBe(0);
    expect(result.toolsByCategory.size).toBe(0);
  });

  it("single type → that type's categories and tools", () => {
    const result = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(result.applicableCategories).toEqual(
      new Set([TOOL_CATEGORIES.style, TOOL_CATEGORIES.label, TOOL_CATEGORIES.align]),
    );
    expect(result.applicableTools.map((t) => t.toolId)).toEqual([
      "label-text",
      "style-fill",
      "style-stroke",
    ]);
    expect(result.toolsByCategory.has(TOOL_CATEGORIES.cornerRadius)).toBe(false);
    expect(result.toolsByCategory.has(TOOL_CATEGORIES.align)).toBe(false); // minNodeCount
  });

  it("multi-select union keeps subset-only categories (Property 2)", () => {
    const result = resolveApplicableSelectionTools({
      selection: {
        nodeIds: [asNodeId("n1"), asNodeId("n2")],
        connectorIds: [], groupIds: []
      },
      document: makeDoc([makeNode("n1", "rect"), makeNode("n2", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(result.applicableCategories).toEqual(
      new Set([
        TOOL_CATEGORIES.style,
        TOOL_CATEGORIES.cornerRadius,
        TOOL_CATEGORIES.label,
        TOOL_CATEGORIES.align,
      ]),
    );
    expect(result.applicableTools.some((t) => t.toolId === "corner-radius")).toBe(true);
    expect(result.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(true);
  });

  it("mixed node+connector keeps both sides' categories (Property 2)", () => {
    const result = resolveApplicableSelectionTools({
      selection: {
        nodeIds: [asNodeId("n1")],
        connectorIds: [asConnectorId("c1")], groupIds: []
      },
      document: makeDoc([makeNode("n1", "code")], [makeConnector("c1")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(result.applicableCategories).toEqual(
      new Set([
        TOOL_CATEGORIES.label,
        TOOL_CATEGORIES.align,
        TOOL_CATEGORIES.style,
        TOOL_CATEGORIES.connector,
      ]),
    );
    expect(result.applicableTools.map((t) => t.toolId)).toContain("connector-routing");
    expect(result.applicableTools.map((t) => t.toolId)).toContain("label-text");
    expect(result.applicableTools.map((t) => t.toolId)).toContain("style-fill");
  });

  it("omits tools that fail applicability (Property 3)", () => {
    const oneNode = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "rect")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(oneNode.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(false);

    const twoNodes = resolveApplicableSelectionTools({
      selection: {
        nodeIds: [asNodeId("n1"), asNodeId("n2")],
        connectorIds: [], groupIds: []
      },
      document: makeDoc([makeNode("n1", "rect"), makeNode("n2", "rect")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(twoNodes.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(true);
  });

  it("matches align-distribute for connector-only side groups when OR flag is set", () => {
    const alignConnectors = new DefaultConnectorRegistry();
    alignConnectors.register(
      connectorDef("default", [
        TOOL_CATEGORIES.style,
        TOOL_CATEGORIES.connector,
        TOOL_CATEGORIES.label,
        TOOL_CATEGORIES.align,
      ]),
    );

    const toolsWithOr: readonly SelectionToolDefinition[] = [
      tool(
        "align-distribute",
        TOOL_CATEGORIES.align,
        { minNodeCount: 2, orHasConnectorSideGroup: true },
        { applyMode: "selectionAsUnit", surfaces: ["floatingPanel"] },
      ),
    ];

    const withGroup = resolveApplicableSelectionTools({
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] },
      document: makeDoc(
        [],
        [
          {
            ...makeConnector("c1"),
            source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "p:n:0.2" },
            target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "p:s:0.5" },
          },
        ],
      ),
      nodeRegistry,
      connectorRegistry: alignConnectors,
      selectionTools: toolsWithOr,
    });
    expect(withGroup.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(true);

    const withoutGroup = resolveApplicableSelectionTools({
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] },
      document: makeDoc([], [makeConnector("c1")]),
      nodeRegistry,
      connectorRegistry: alignConnectors,
      selectionTools: toolsWithOr,
    });
    expect(withoutGroup.applicableTools.some((t) => t.toolId === "align-distribute")).toBe(false);
  });

  it("retains multiple tools in the same category (Property 4)", () => {
    const result = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    const styleTools = result.toolsByCategory.get(TOOL_CATEGORIES.style) ?? [];
    expect(styleTools.map((t) => t.toolId)).toEqual(["style-fill", "style-stroke"]);
  });

  it("hides orphan tools and inactive categories", () => {
    const result = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    expect(result.applicableTools.some((t) => t.toolId === "orphan-tool")).toBe(false);
    expect(result.applicableTools.some((t) => t.toolId === "inactive-only")).toBe(false);
    expect(result.applicableTools.some((t) => t.toolId === "diagram-defaults")).toBe(false);
  });

  it("sorts tools by propertiesOrder then toolId localeCompare", () => {
    const unordered = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: SELECTION_TOOLS,
    });
    const unorderedIds = unordered.applicableTools.map((t) => t.toolId);
    expect(unorderedIds).toEqual([...unorderedIds].sort((a, b) => a.localeCompare(b)));

    const orderedTools: readonly SelectionToolDefinition[] = [
      tool("style-fill", TOOL_CATEGORIES.style, { minSelectedCount: 1 }, { propertiesOrder: 20 }),
      tool("style-stroke", TOOL_CATEGORIES.style, { minSelectedCount: 1 }, {
        propertiesOrder: 10,
        propertiesColumnSpan: 4,
      }),
      tool("label-text", TOOL_CATEGORIES.label, { minSelectedCount: 1 }, { propertiesOrder: 5 }),
    ];
    const ordered = resolveApplicableSelectionTools({
      selection: { nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] },
      document: makeDoc([makeNode("n1", "circle")]),
      nodeRegistry,
      connectorRegistry,
      selectionTools: orderedTools,
    });
    expect(ordered.applicableTools.map((t) => t.toolId)).toEqual([
      "label-text",
      "style-stroke",
      "style-fill",
    ]);
    expect(ordered.toolsByCategory.get(TOOL_CATEGORIES.style)?.map((t) => t.toolId)).toEqual([
      "style-stroke",
      "style-fill",
    ]);
  });
});
