// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { asConnectorId, asNodeId, resolvePortWorldFromRegistry, type SelectionOverlayContext } from "@drwr/core";

import { makeDocument, makeNodeRegistry, squareNode } from "../testUtils";
import { createConnectorSelectionOverlayRenderer } from "./connectorSelectionOverlay";

const SVG_NS = "http://www.w3.org/2000/svg";

function renderOverlay(ctx: SelectionOverlayContext): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  createConnectorSelectionOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

function selectionContext(
  selection: SelectionOverlayContext["selection"],
  connectorOverrides: Partial<{
    routing: "straight" | "bezier" | "orthogonal";
    waypoints: Array<{ x: number; y: number }>;
  }> = {},
): SelectionOverlayContext {
  const nodeRegistry = makeNodeRegistry();
  const nodes = [
    squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
  ];
  const document = makeDocument(nodes, [
    {
      id: asConnectorId("c1"),
      type: "default",
      source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" },
      target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" },
      routing: connectorOverrides.routing ?? "straight",
      waypoints: connectorOverrides.waypoints ?? [],
      zIndex: 0,
      style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
    },
  ]);
  return { document, nodeRegistry, selection, marqueeRect: null };
}

describe("createConnectorSelectionOverlayRenderer", () => {
  it("draws endpoint markers for a single connector selection", () => {
    const ctx = selectionContext({ nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] });
    const root = renderOverlay(ctx);

    expect(root.querySelector('[data-connector-endpoint="source"]')).not.toBeNull();
    expect(root.querySelector('[data-connector-endpoint="target"]')).not.toBeNull();
  });

  it("draws endpoint markers but no waypoints when nodes are also selected", () => {
    const ctx = selectionContext({
      nodeIds: [asNodeId("n1")],
      connectorIds: [asConnectorId("c1")], groupIds: []
    });
    const root = renderOverlay(ctx);
    expect(root.querySelectorAll("[data-connector-endpoint]")).toHaveLength(2);
    expect(root.querySelectorAll("[data-waypoint-handle]")).toHaveLength(0);
  });

  it("draws endpoint markers only for two selected connectors", () => {
    const nodeRegistry = makeNodeRegistry();
    const nodes = [
      squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
      squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
      squareNode("n3", { x: 400, y: 0, width: 80, height: 80 }),
    ];
    const document = makeDocument(nodes, [
      {
        id: asConnectorId("c1"),
        type: "default",
        source: { kind: "port" as const, nodeId: asNodeId("n1"), portId: "east" },
        target: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "west" },
        routing: "bezier",
        waypoints: [{ x: 140, y: 40 }],
        zIndex: 0,
        style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
      },
      {
        id: asConnectorId("c2"),
        type: "default",
        source: { kind: "port" as const, nodeId: asNodeId("n2"), portId: "east" },
        target: { kind: "port" as const, nodeId: asNodeId("n3"), portId: "west" },
        routing: "bezier",
        waypoints: [{ x: 340, y: 40 }],
        zIndex: 0,
        style: { stroke: "#000", strokeWidth: 1, strokeDasharray: "solid", opacity: 1 },
      },
    ]);
    const ctx: SelectionOverlayContext = {
      document,
      nodeRegistry,
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1"), asConnectorId("c2")], groupIds: [] },
      marqueeRect: null,
    };
    const root = renderOverlay(ctx);
    expect(root.querySelectorAll("[data-connector-endpoint]")).toHaveLength(4);
    expect(root.querySelectorAll("[data-waypoint-handle]")).toHaveLength(0);
  });

  it("draws waypoint handles for bezier routing", () => {
    const ctx = selectionContext(
      { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] },
      { routing: "bezier", waypoints: [{ x: 140, y: 40 }] },
    );
    const root = renderOverlay(ctx);
    expect(root.querySelectorAll("[data-waypoint-handle]")).toHaveLength(1);
  });

  it("uses resolvePortWorld attachment positions for endpoints", () => {
    const ctx = selectionContext({ nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] });
    const sourceNode = ctx.document.nodes[0]!;
    const targetNode = ctx.document.nodes[1]!;
    const expectedSource = resolvePortWorldFromRegistry(ctx.nodeRegistry, sourceNode, "east")
      .position;
    const expectedTarget = resolvePortWorldFromRegistry(ctx.nodeRegistry, targetNode, "west")
      .position;

    const root = renderOverlay(ctx);
    const sourceEl = root.querySelector('[data-connector-endpoint="source"]')!;
    const targetEl = root.querySelector('[data-connector-endpoint="target"]')!;

    expect(Number(sourceEl.getAttribute("cx"))).toBeCloseTo(expectedSource.x, 5);
    expect(Number(sourceEl.getAttribute("cy"))).toBeCloseTo(expectedSource.y, 5);
    expect(Number(targetEl.getAttribute("cx"))).toBeCloseTo(expectedTarget.x, 5);
    expect(Number(targetEl.getAttribute("cy"))).toBeCloseTo(expectedTarget.y, 5);
  });
});
