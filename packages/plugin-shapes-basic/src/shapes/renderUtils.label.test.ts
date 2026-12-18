// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { createNodeRecord, asNodeId, LABEL_COLOR } from "@drwr/core";

import { drawCanvasNodeLabel, drawSvgNodeLabel, SVG_NS } from "./renderUtils";

const LABEL_FONT_SIZE = 12;

function labeledNode(
  align: "left" | "center" | "right",
  verticalAlign: "above" | "top" | "middle" | "bottom",
  text = "Label",
) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "square",
    bounds: { x: 0, y: 0, width: 100, height: 80 },
    label: { text, align, verticalAlign },
  });
}

describe("node label rendering with alignment", () => {
  it("keeps world font size and counter-scales when node is scaled uniformly", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = createNodeRecord({
      id: asNodeId("scaled"),
      type: "square",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      scaleX: 2,
      scaleY: 2,
      label: { text: "Label" },
    });
    drawSvgNodeLabel(group, node, 12, LABEL_COLOR);
    const text = group.querySelector("text");
    expect(text?.getAttribute("font-size")).toBe("12");
    const wrapper = text?.parentElement;
    expect(wrapper?.getAttribute("transform")).toContain("scale(0.5, 0.5)");
  });

  it("uses the label font family when set", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = createNodeRecord({
      id: asNodeId("fonted"),
      type: "square",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      label: { text: "Label", fontFamily: "Georgia, serif" },
    });
    drawSvgNodeLabel(group, node, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(group.querySelector("text")?.getAttribute("font-family")).toBe("Georgia, serif");
  });

  it("counter-scales non-uniformly so squashed shapes do not stretch glyphs", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = createNodeRecord({
      id: asNodeId("squashed"),
      type: "square",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      scaleX: 0.5,
      scaleY: 1,
      label: { text: "Master" },
    });
    drawSvgNodeLabel(group, node, 12, LABEL_COLOR);
    const text = group.querySelector("text");
    expect(text?.getAttribute("font-size")).toBe("12");
    const wrapper = text?.parentElement;
    expect(wrapper?.getAttribute("transform")).toContain("scale(2, 1)");
  });

  it("still draws wrapped labels while the node label is being edited inline", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = labeledNode("center", "middle", "Hello world again");
    drawSvgNodeLabel(group, node, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(group.querySelectorAll("tspan").length).toBeGreaterThan(1);
  });

  it("SVG text-anchor matches horizontal alignment and uses top block baseline", () => {
    const cases = [
      { align: "left" as const, verticalAlign: "above" as const, anchor: "start" },
      { align: "left" as const, verticalAlign: "top" as const, anchor: "start" },
      { align: "center" as const, verticalAlign: "middle" as const, anchor: "middle" },
      { align: "right" as const, verticalAlign: "bottom" as const, anchor: "end" },
    ];
    for (const { align, verticalAlign, anchor } of cases) {
      const group = document.createElementNS(SVG_NS, "g");
      drawSvgNodeLabel(group, labeledNode(align, verticalAlign), LABEL_FONT_SIZE, LABEL_COLOR);
      const text = group.querySelector("text");
      expect(text?.getAttribute("text-anchor")).toBe(anchor);
      expect(text?.getAttribute("dominant-baseline")).toBe("text-before-edge");
      if (verticalAlign === "above") {
        const y = Number(text?.querySelector("tspan")?.getAttribute("y"));
        expect(y).toBeLessThan(0);
      }
    }
  });

  it("wraps long labels into multiple tspans", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = createNodeRecord({
      id: asNodeId("wrap"),
      type: "square",
      bounds: { x: 0, y: 0, width: 60, height: 80 },
      label: { text: "Hello world again" },
    });
    drawSvgNodeLabel(group, node, LABEL_FONT_SIZE, LABEL_COLOR);
    const tspans = group.querySelectorAll("tspan");
    expect(tspans.length).toBeGreaterThan(1);
  });

  it("canvas textAlign matches horizontal alignment and uses top baseline", () => {
    const cases = [
      { align: "left" as const, verticalAlign: "top" as const, alignAttr: "left" },
      { align: "center" as const, verticalAlign: "middle" as const, alignAttr: "center" },
      { align: "right" as const, verticalAlign: "bottom" as const, alignAttr: "right" },
    ];
    for (const { align, verticalAlign, alignAttr } of cases) {
      let capturedAlign = "";
      let capturedBaseline = "";
      const ctx = {
        save: () => {},
        restore: () => {},
        fillStyle: "",
        font: "",
        textAlign: "",
        textBaseline: "",
        globalAlpha: 1,
        setLineDash: () => {},
        measureText: (text: string) => ({ width: text.length * 8 }),
        fillText: () => {},
      } as unknown as CanvasRenderingContext2D;
      Object.defineProperty(ctx, "textAlign", {
        set(value: string) {
          capturedAlign = value;
        },
        get() {
          return capturedAlign;
        },
      });
      Object.defineProperty(ctx, "textBaseline", {
        set(value: string) {
          capturedBaseline = value;
        },
        get() {
          return capturedBaseline;
        },
      });
      drawCanvasNodeLabel(ctx, labeledNode(align, verticalAlign), LABEL_FONT_SIZE, LABEL_COLOR);
      expect(capturedAlign).toBe(alignAttr);
      expect(capturedBaseline).toBe("top");
    }
  });

  it("canvas draws multiple lines for wrapped labels", () => {
    let drawCount = 0;
    const ctx = {
      save: () => {},
      restore: () => {},
      fillStyle: "",
      font: "",
      textAlign: "center",
      textBaseline: "top",
      globalAlpha: 1,
      setLineDash: () => {},
      measureText: (text: string) => ({ width: text.length * 8 }),
      fillText: () => {
        drawCount += 1;
      },
    } as unknown as CanvasRenderingContext2D;

    const node = createNodeRecord({
      id: asNodeId("wrap-canvas"),
      type: "square",
      bounds: { x: 0, y: 0, width: 60, height: 80 },
      label: { text: "Hello world again" },
    });
    drawCanvasNodeLabel(ctx, node, LABEL_FONT_SIZE, LABEL_COLOR);
    expect(drawCount).toBeGreaterThan(1);
  });

  it("skips drawing when the node label is being edited", () => {
    const group = document.createElementNS(SVG_NS, "g");
    const node = labeledNode("center", "middle");
    drawSvgNodeLabel(group, node, LABEL_FONT_SIZE, LABEL_COLOR, {
      kind: "node",
      nodeId: node.id,
    });
    expect(group.querySelector("text")).toBeNull();
  });
});
