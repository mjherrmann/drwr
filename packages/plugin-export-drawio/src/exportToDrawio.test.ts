import { describe, expect, it } from "vitest";

import { asNodeId, type SerializedDiagramDocument } from "@drwr/core";

import { exportToDrawio } from "./exportToDrawio";
import { nodeToDrawioGeometry, portToConnectionPoint } from "./geometry";

function sampleDocument(
  overrides: Partial<SerializedDiagramDocument> = {},
): SerializedDiagramDocument {
  return {
    id: "doc-1",
    name: "Sample",
    version: 1,
    viewport: { panX: 0, panY: 0, zoom: 1 },
    grid: { gridUnitPx: 16, snapEnabled: true },
    nodes: [
      {
        id: "a",
        type: "rectangle",
        bounds: { x: 40, y: 40, width: 120, height: 80 },
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 1,
        style: {
          fill: "#e4e4e7",
          stroke: "#171717",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
        label: { text: "Start" },
        payload: { width: 120, height: 80 },
      },
      {
        id: "b",
        type: "diamond",
        bounds: { x: 220, y: 40, width: 100, height: 100 },
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 2,
        style: {
          fill: "#fff2cc",
          stroke: "#d6b656",
          strokeWidth: 1,
          strokeDasharray: "solid",
          fillOpacity: 1,
          strokeOpacity: 1,
        },
        label: { text: "OK?" },
        payload: { width: 100, height: 100 },
      },
    ],
    connectors: [
      {
        id: "e1",
        type: "default",
        source: { kind: "port", nodeId: asNodeId("a"), portId: "east" },
        target: { kind: "port", nodeId: asNodeId("b"), portId: "west" },
        routing: "orthogonal",
        waypoints: [],
        zIndex: 3,
        style: {
          stroke: "#171717",
          strokeWidth: 1,
          strokeDasharray: "solid",
          opacity: 1,
        },
        arrowEnd: "triangle",
        label: { text: "Yes" },
        payload: {},
      },
    ],
    ...overrides,
  };
}

describe("exportToDrawio", () => {
  it("emits an mxfile with vertices, edges, and escaped labels", () => {
    const xml = exportToDrawio(sampleDocument());

    expect(xml).toContain("<mxfile ");
    expect(xml).toContain('name="Sample"');
    expect(xml).toContain('id="n_a"');
    expect(xml).toContain('id="n_b"');
    expect(xml).toContain('id="c_e1"');
    expect(xml).toContain("rhombus");
    expect(xml).toContain("edgeStyle=orthogonalEdgeStyle");
    expect(xml).toContain("endArrow=block");
    expect(xml).toContain('source="n_a"');
    expect(xml).toContain('target="n_b"');
    expect(xml).toContain("exitX=1");
    expect(xml).toContain("entryX=0");
    expect(xml).toContain('value="Yes"');
    expect(xml).toContain("<mxGeometry relative=\"1\" as=\"geometry\">");
  });

  it("escapes XML special characters in labels and page names", () => {
    const xml = exportToDrawio(
      sampleDocument({
        name: 'A & B <C>"',
        nodes: [
          {
            ...sampleDocument().nodes[0]!,
            label: { text: 'Say "hi" & <bye>' },
          },
        ],
        connectors: [],
      }),
    );

    expect(xml).toContain('name="A &amp; B &lt;C&gt;&quot;"');
    expect(xml).toContain('value="Say &quot;hi&quot; &amp; &lt;bye&gt;"');
  });

  it("exports free endpoint connectors with absolute points", () => {
    const xml = exportToDrawio(
      sampleDocument({
        nodes: [],
        connectors: [
          {
            id: "free",
            type: "default",
            source: { kind: "free", position: { x: 10, y: 20 } },
            target: { kind: "free", position: { x: 110, y: 120 } },
            routing: "straight",
            waypoints: [{ x: 60, y: 70 }],
            zIndex: 1,
            style: {
              stroke: "#000",
              strokeWidth: 2,
              strokeDasharray: "dashed",
              opacity: 1,
            },
            payload: {},
          },
        ],
      }),
    );

    expect(xml).toContain('as="sourcePoint"');
    expect(xml).toContain('as="targetPoint"');
    expect(xml).toContain('<Array as="points">');
    expect(xml).toContain("dashed=1");
    expect(xml).not.toContain("source=");
    expect(xml).not.toContain("target=");
  });

  it("bakes scale into geometry while keeping rotation in style", () => {
    const node = {
      ...sampleDocument().nodes[0]!,
      scaleX: 2,
      scaleY: 0.5,
      rotation: 45,
    };
    const geom = nodeToDrawioGeometry(node);
    expect(geom.width).toBe(240);
    expect(geom.height).toBe(40);
    expect(geom.x).toBe(node.bounds.x + node.bounds.width / 2 - 120);
    expect(geom.y).toBe(node.bounds.y + node.bounds.height / 2 - 20);

    const xml = exportToDrawio(sampleDocument({ nodes: [node], connectors: [] }));
    expect(xml).toContain("rotation=45");
    expect(xml).toContain('width="240"');
    expect(xml).toContain('height="40"');
  });
});

describe("portToConnectionPoint", () => {
  it("maps cardinals and parametric ports", () => {
    expect(portToConnectionPoint("north")).toEqual({ x: 0.5, y: 0 });
    expect(portToConnectionPoint("east")).toEqual({ x: 1, y: 0.5 });
    expect(portToConnectionPoint("p:n:0.25")).toEqual({ x: 0.25, y: 0 });
    expect(portToConnectionPoint("p:e:0.75")).toEqual({ x: 1, y: 0.75 });
    expect(portToConnectionPoint(undefined)).toBeUndefined();
    expect(portToConnectionPoint("unknown")).toBeUndefined();
  });
});
