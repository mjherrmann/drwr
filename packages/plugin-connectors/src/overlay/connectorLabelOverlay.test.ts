// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { asConnectorId, asNodeId, labelAtPathMidpoint, type SelectionOverlayContext } from "@drwr/core";

import { createConnectorLabelOverlayRenderer } from "./connectorLabelOverlay";
import { connectorRecord, makeDocument, makeNodeRegistry, squareNode } from "../testUtils";

const SVG_NS = "http://www.w3.org/2000/svg";

function renderSvgOverlay(ctx: SelectionOverlayContext): SVGGElement {
  const worldRoot = document.createElementNS(SVG_NS, "g");
  createConnectorLabelOverlayRenderer().renderSvg(worldRoot, ctx);
  return worldRoot;
}

function labeledConnectorDocument() {
  const nodes = [
    squareNode("n1", { x: 0, y: 0, width: 80, height: 80 }),
    squareNode("n2", { x: 200, y: 0, width: 80, height: 80 }),
  ];
  const connectors = [
    connectorRecord(
      { nodeId: asNodeId("n1") },
      { nodeId: asNodeId("n2") },
      "straight",
      [],
      "c1",
    ),
  ];
  connectors[0] = {
    ...connectors[0]!,
    label: { text: "edge", offset: { x: 4, y: -2 } },
  };
  return makeDocument(nodes, connectors);
}

describe("createConnectorLabelOverlayRenderer", () => {
  it("draws a handle at path midpoint plus offset for a single labeled connector", () => {
    const document = labeledConnectorDocument();
    const nodeRegistry = makeNodeRegistry();
    const ctx: SelectionOverlayContext = {
      document,
      nodeRegistry,
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] },
      marqueeRect: null,
    };
    const root = renderSvgOverlay(ctx);
    const handle = root.querySelector("[data-connector-label-handle]");
    expect(handle).not.toBeNull();
    const midpoint = labelAtPathMidpoint([
      { x: 80, y: 40 },
      { x: 200, y: 40 },
    ])!;
    expect(Number(handle!.getAttribute("cx"))).toBeCloseTo(midpoint.x + 4);
    expect(Number(handle!.getAttribute("cy"))).toBeCloseTo(midpoint.y - 2);
  });

  it("skips the handle when label text is empty or multiple connectors are selected", () => {
    const document = labeledConnectorDocument();
    const noLabelDoc = {
      ...document,
      connectors: [{ ...document.connectors[0]!, label: { text: "" } }],
    };
    const nodeRegistry = makeNodeRegistry();
    const emptyLabel = renderSvgOverlay({
      document: noLabelDoc,
      nodeRegistry,
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1")], groupIds: [] },
      marqueeRect: null,
    });
    expect(emptyLabel.querySelector("[data-connector-label-handle]")).toBeNull();

    const multiDocument = labeledConnectorDocument();
    const c2 = asConnectorId("c2");
    const multiDoc = {
      ...multiDocument,
      connectors: [
        ...multiDocument.connectors,
        { ...multiDocument.connectors[0]!, id: c2 },
      ],
    };
    const multi = renderSvgOverlay({
      document: multiDoc,
      nodeRegistry,
      selection: { nodeIds: [], connectorIds: [asConnectorId("c1"), c2], groupIds: [] },
      marqueeRect: null,
    });
    expect(multi.querySelector("[data-connector-label-handle]")).toBeNull();
  });
});
