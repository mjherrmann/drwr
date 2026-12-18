// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import type { ConnectorRecord, DiagramLabel } from "@drwr/core";
import { asConnectorId, asNodeId, LABEL_COLOR } from "@drwr/core";

import {
  applyCanvasConnectorStyle,
  applySvgConnectorStyle,
  drawCanvasConnectorLabel,
  drawSvgConnectorLabel,
  SVG_NS,
} from "./renderUtils";

const CONNECTOR_ID = asConnectorId("c-test");

const LABEL_FONT_SIZE = 12;

function connectorWithDash(strokeDasharray: string): ConnectorRecord {
  return {
    id: CONNECTOR_ID,
    type: "default",
    source: { kind: "port" as const, nodeId: asNodeId("n1") },
    target: { kind: "port" as const, nodeId: asNodeId("n2") },
    routing: "straight",
    waypoints: [],
    zIndex: 0,
    style: { stroke: "#000", strokeWidth: 2, strokeDasharray, opacity: 1 },
  };
}

describe("connector stroke dash style", () => {
  it("maps dashed and dotted tokens to SVG stroke-dasharray", () => {
    const dashed = document.createElementNS(SVG_NS, "path");
    applySvgConnectorStyle(dashed, connectorWithDash("dashed"), 2);
    expect(dashed.getAttribute("stroke-dasharray")).toBe("6 4");

    const dotted = document.createElementNS(SVG_NS, "path");
    applySvgConnectorStyle(dotted, connectorWithDash("dotted"), 2);
    expect(dotted.getAttribute("stroke-dasharray")).toBe("1.5 3.5");

    const solid = document.createElementNS(SVG_NS, "path");
    applySvgConnectorStyle(solid, connectorWithDash("solid"), 2);
    expect(solid.hasAttribute("stroke-dasharray")).toBe(false);
  });

  it("maps tokens to canvas setLineDash patterns", () => {
    const dashes: number[][] = [];
    const ctx = {
      strokeStyle: "",
      lineWidth: 0,
      globalAlpha: 1,
      setLineDash: (pattern: number[]) => {
        dashes.push([...pattern]);
      },
    } as unknown as CanvasRenderingContext2D;

    applyCanvasConnectorStyle(ctx, connectorWithDash("dashed"), 2);
    applyCanvasConnectorStyle(ctx, connectorWithDash("dotted"), 2);
    applyCanvasConnectorStyle(ctx, connectorWithDash("solid"), 2);

    expect(dashes).toEqual([[6, 4], [1.5, 3.5], []]);
  });
});

describe("connector label backing", () => {
  it("SVG output includes rect before text element", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const label: DiagramLabel = { text: "flow" };
    drawSvgConnectorLabel(group, CONNECTOR_ID, label, { x: 50, y: 40 }, LABEL_FONT_SIZE, LABEL_COLOR);

    const rect = group.querySelector("rect");
    const text = group.querySelector("text");
    expect(rect).not.toBeNull();
    expect(text).not.toBeNull();
    expect(rect?.getAttribute("fill")).toBe("var(--diagram-canvas-bg, #ffffff)");
    expect(Array.from(group.children).indexOf(rect!)).toBeLessThan(
      Array.from(group.children).indexOf(text!),
    );
  });

  it("canvas path fills backing with a concrete color before fillText", () => {
    const ops: string[] = [];
    let fillStyle = "";
    const ctx = {
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      get fillStyle() {
        return fillStyle;
      },
      set fillStyle(value: string) {
        fillStyle = value;
        ops.push(`fillStyle:${value}`);
      },
      font: "",
      textAlign: "",
      textBaseline: "",
      globalAlpha: 1,
      setLineDash: () => {},
      measureText: (text: string) => ({ width: text.length * 6 }),
      fillRect: () => ops.push("fillRect"),
      fillText: () => ops.push("fillText"),
    } as unknown as CanvasRenderingContext2D;

    drawCanvasConnectorLabel(ctx, CONNECTOR_ID, { text: "flow" }, { x: 50, y: 40 }, LABEL_FONT_SIZE, LABEL_COLOR);
    const backingFill = ops.find((op) => op.startsWith("fillStyle:") && op !== "fillStyle:#000000");
    expect(backingFill).toBeDefined();
    expect(backingFill).not.toContain("var(");
    expect(ops.indexOf("fillRect")).toBeLessThan(ops.indexOf("fillText"));
  });

  it("canvas path calls fillRect before fillText", () => {
    const ops: string[] = [];
    const ctx = {
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      fillStyle: "",
      font: "",
      textAlign: "",
      textBaseline: "",
      globalAlpha: 1,
      setLineDash: () => {},
      measureText: (text: string) => ({ width: text.length * 6 }),
      fillRect: () => ops.push("fillRect"),
      fillText: () => ops.push("fillText"),
    } as unknown as CanvasRenderingContext2D;

    drawCanvasConnectorLabel(ctx, CONNECTOR_ID, { text: "flow" }, { x: 50, y: 40 }, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(ops.indexOf("fillRect")).toBeLessThan(ops.indexOf("fillText"));
  });

  it("still draws the SVG label while the matching connector is being edited", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const label: DiagramLabel = { text: "flow" };
    drawSvgConnectorLabel(group, CONNECTOR_ID, label, { x: 50, y: 40 }, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(group.querySelector("text")).not.toBeNull();
  });

  it("still draws the canvas label while the matching connector is being edited", () => {
    const ops: string[] = [];
    const ctx = {
      save: () => ops.push("save"),
      restore: () => ops.push("restore"),
      fillStyle: "",
      font: "",
      textAlign: "",
      textBaseline: "",
      globalAlpha: 1,
      setLineDash: () => {},
      measureText: (text: string) => ({ width: text.length * 6 }),
      fillRect: () => ops.push("fillRect"),
      fillText: () => ops.push("fillText"),
    } as unknown as CanvasRenderingContext2D;

    drawCanvasConnectorLabel(ctx, CONNECTOR_ID, { text: "flow" }, { x: 50, y: 40 }, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(ops).toContain("fillText");
  });
});
