import { describe, expect, it } from "vitest";
import fc from "fast-check";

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
  resolveApplicableSelectionTools,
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

const TYPE_FIXTURES: readonly {
  readonly kind: "node" | "connector";
  readonly typeId: string;
  readonly categories: readonly ToolCategoryId[];
}[] = [
  {
    kind: "node",
    typeId: "rect",
    categories: [
      TOOL_CATEGORIES.style,
      TOOL_CATEGORIES.cornerRadius,
      TOOL_CATEGORIES.label,
      TOOL_CATEGORIES.align,
    ],
  },
  {
    kind: "node",
    typeId: "circle",
    categories: [TOOL_CATEGORIES.style, TOOL_CATEGORIES.label, TOOL_CATEGORIES.align],
  },
  {
    kind: "node",
    typeId: "code",
    categories: [TOOL_CATEGORIES.label, TOOL_CATEGORIES.align],
  },
  {
    kind: "connector",
    typeId: "default",
    categories: [TOOL_CATEGORIES.style, TOOL_CATEGORIES.connector, TOOL_CATEGORIES.label],
  },
];

function nodeDef(typeId: string, categories: readonly ToolCategoryId[]): NodeTypeDefinition {
  return {
    typeId,
    createDefault: () =>
      createNodeRecord({
        id: asNodeId("n"),
        type: typeId,
        bounds: { x: 0, y: 0, width: 10, height: 10 },
      }),
    getPorts: () => [],
    renderers: NODE_TRIAD,
    supportedToolCategories: categories,
  };
}

function connectorDef(
  typeId: string,
  categories: readonly ToolCategoryId[],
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
    supportedToolCategories: categories,
  };
}

const SELECTION_TOOLS: readonly SelectionToolDefinition[] = [
  {
    toolId: "style-fill",
    label: "Fill",
    category: TOOL_CATEGORIES.style,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: { minSelectedCount: 1 },
  },
  {
    toolId: "corner-radius",
    label: "Corner",
    category: TOOL_CATEGORIES.cornerRadius,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: { minSelectedCount: 1 },
  },
  {
    toolId: "label-text",
    label: "Label",
    category: TOOL_CATEGORIES.label,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: { minSelectedCount: 1 },
  },
  {
    toolId: "connector-routing",
    label: "Routing",
    category: TOOL_CATEGORIES.connector,
    isDefaultTool: false,
    applyMode: "perTarget",
    surfaces: ["propertiesPanel"],
    applicability: { minSelectedCount: 1 },
  },
  {
    toolId: "align-distribute",
    label: "Align",
    category: TOOL_CATEGORIES.align,
    isDefaultTool: false,
    applyMode: "selectionAsUnit",
    surfaces: ["floatingPanel"],
    applicability: { minNodeCount: 2, orHasConnectorSideGroup: true },
  },
];

describe("Property 2: Applicable categories are full union", () => {
  it("random selections yield applicableCategories equal to set union", () => {
    const nodeRegistry = new DefaultNodeRegistry();
    const connectorRegistry = new DefaultConnectorRegistry();
    for (const fixture of TYPE_FIXTURES) {
      if (fixture.kind === "node") {
        nodeRegistry.register(nodeDef(fixture.typeId, fixture.categories));
      } else {
        connectorRegistry.register(connectorDef(fixture.typeId, fixture.categories));
      }
    }

    const nodeFixtures = TYPE_FIXTURES.filter((f) => f.kind === "node");
    const connectorFixtures = TYPE_FIXTURES.filter((f) => f.kind === "connector");

    fc.assert(
      fc.property(
        fc.subarray(nodeFixtures.map((f) => f.typeId), { minLength: 0 }),
        fc.subarray(connectorFixtures.map((f) => f.typeId), { minLength: 0 }),
        (nodeTypes, connectorTypes) => {
          fc.pre(nodeTypes.length + connectorTypes.length > 0);

          const nodes = nodeTypes.map((typeId, i) =>
            createNodeRecord({
              id: asNodeId(`n${i}`),
              type: typeId,
              bounds: { x: i * 10, y: 0, width: 20, height: 20 },
            }),
          );
          const connectors: ConnectorRecord[] = connectorTypes.map((typeId, i) => ({
            id: asConnectorId(`c${i}`),
            type: typeId,
            source: { kind: "port" as const, nodeId: asNodeId("a"), portId: "p" },
            target: { kind: "port" as const, nodeId: asNodeId("b"), portId: "p" },
            routing: "straight",
            zIndex: 0,
            style: { stroke: "#000", strokeWidth: 1, opacity: 1, strokeDasharray: "solid" },
            waypoints: [],
          }));

          const document: DiagramDocument = {
            ...createEmptyDocument(),
            nodes,
            connectors,
          };
          const selection = {
            nodeIds: nodes.map((n) => n.id),
            connectorIds: connectors.map((c) => c.id), groupIds: []
          };

          const expectedSets = [
            ...nodes.map((n) => supportedCategoriesForType(nodeRegistry.get(n.type))),
            ...connectors.map((c) =>
              supportedCategoriesForType(connectorRegistry.get(c.type)),
            ),
          ];
          const expectedUnion = unionCategories(expectedSets);

          const result = resolveApplicableSelectionTools({
            selection,
            document,
            nodeRegistry,
            connectorRegistry,
            selectionTools: SELECTION_TOOLS,
          });

          expect(result.applicableCategories).toEqual(expectedUnion);
          for (const tool of result.applicableTools) {
            expect(expectedUnion.has(tool.category)).toBe(true);
            expect(tool.isDefaultTool).toBe(false);
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
