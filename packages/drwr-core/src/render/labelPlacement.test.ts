import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import {
  LABEL_INSET_PX,
  LABEL_OUTSIDE_GAP_PX,
  canvasTextAlign,
  canvasTextBaseline,
  effectiveHorizontalAlign,
  effectiveLabelFontSize,
  effectiveLabelFontWeight,
  effectiveLabelVerticalAdjust,
  effectiveVerticalAlign,
  labelCounterScale,
  localLabelFontSize,
  localStrokeWidth,
  nodeLabelLocalAnchor,
  svgDominantBaseline,
  svgTextAnchor,
} from "./labelPlacement";

function nodeWithLabel(
  width: number,
  height: number,
  label?: {
    align?: "left" | "center" | "right";
    verticalAlign?: "above" | "top" | "middle" | "bottom";
    offset?: { x: number; y: number };
  },
) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "t",
    bounds: { x: 0, y: 0, width, height },
    ...(label === undefined
      ? {}
      : {
          label: {
            text: "Label",
            ...label,
          },
        }),
  });
}

describe("labelPlacement helpers", () => {
  it("defaults horizontal and vertical alignment when absent", () => {
    expect(effectiveHorizontalAlign(undefined)).toBe("center");
    expect(effectiveVerticalAlign(undefined)).toBe("middle");
    expect(effectiveHorizontalAlign({ text: "x" })).toBe("center");
    expect(effectiveVerticalAlign({ text: "x" })).toBe("middle");
  });

  it("uses label fontSize when set, otherwise fallback", () => {
    expect(effectiveLabelFontSize(undefined, 12)).toBe(12);
    expect(effectiveLabelFontSize({ text: "x" }, 12)).toBe(12);
    expect(effectiveLabelFontSize({ text: "x", fontSize: 16 }, 12)).toBe(16);
  });

  it("effectiveLabelFontWeight falls back and clamps", () => {
    expect(effectiveLabelFontWeight(undefined, 400)).toBe(400);
    expect(effectiveLabelFontWeight({ text: "x" }, 400)).toBe(400);
    expect(effectiveLabelFontWeight({ text: "x", fontWeight: 700 }, 400)).toBe(700);
    expect(effectiveLabelFontWeight({ text: "x", fontWeight: 50 }, 400)).toBe(100);
    expect(effectiveLabelFontWeight({ text: "x", fontWeight: 999 }, 400)).toBe(900);
  });

  it("effectiveLabelVerticalAdjust defaults to 0", () => {
    expect(effectiveLabelVerticalAdjust(undefined)).toBe(0);
    expect(effectiveLabelVerticalAdjust({ text: "x" })).toBe(0);
    expect(effectiveLabelVerticalAdjust({ text: "x", verticalAdjust: -3 })).toBe(-3);
  });

  it("places legacy labels at center/middle of Base_Bounds", () => {
    const node = nodeWithLabel(100, 80);
    expect(nodeLabelLocalAnchor(node)).toEqual({ x: 50, y: 40 });
  });

  it("computes anchors for all nine alignment combinations", () => {
    const combos = [
      { align: "left" as const, verticalAlign: "top" as const, x: LABEL_INSET_PX, y: LABEL_INSET_PX },
      { align: "center" as const, verticalAlign: "top" as const, x: 50, y: LABEL_INSET_PX },
      { align: "right" as const, verticalAlign: "top" as const, x: 100 - LABEL_INSET_PX, y: LABEL_INSET_PX },
      { align: "left" as const, verticalAlign: "middle" as const, x: LABEL_INSET_PX, y: 40 },
      { align: "center" as const, verticalAlign: "middle" as const, x: 50, y: 40 },
      { align: "right" as const, verticalAlign: "middle" as const, x: 100 - LABEL_INSET_PX, y: 40 },
      { align: "left" as const, verticalAlign: "bottom" as const, x: LABEL_INSET_PX, y: 80 - LABEL_INSET_PX },
      { align: "center" as const, verticalAlign: "bottom" as const, x: 50, y: 80 - LABEL_INSET_PX },
      {
        align: "right" as const,
        verticalAlign: "bottom" as const,
        x: 100 - LABEL_INSET_PX,
        y: 80 - LABEL_INSET_PX,
      },
    ];
    for (const combo of combos) {
      const node = nodeWithLabel(100, 80, combo);
      expect(nodeLabelLocalAnchor(node)).toEqual({ x: combo.x, y: combo.y });
    }
  });

  it("computes anchors for outside-top (above) alignments", () => {
    const combos = [
      { align: "left" as const, verticalAlign: "above" as const, x: 0, y: -LABEL_OUTSIDE_GAP_PX },
      { align: "center" as const, verticalAlign: "above" as const, x: 50, y: -LABEL_OUTSIDE_GAP_PX },
      {
        align: "right" as const,
        verticalAlign: "above" as const,
        x: 100,
        y: -LABEL_OUTSIDE_GAP_PX,
      },
    ];
    for (const combo of combos) {
      const node = nodeWithLabel(100, 80, combo);
      expect(nodeLabelLocalAnchor(node)).toEqual({ x: combo.x, y: combo.y });
    }
  });

  it("applies label offset on top of alignment anchor", () => {
    const node = nodeWithLabel(100, 80, { align: "left", verticalAlign: "top", offset: { x: 3, y: -2 } });
    expect(nodeLabelLocalAnchor(node)).toEqual({ x: LABEL_INSET_PX + 3, y: LABEL_INSET_PX - 2 });
  });

  it("keeps a fixed world-space inset when the node is scaled", () => {
    const node = createNodeRecord({
      id: asNodeId("scaled"),
      type: "t",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      scaleX: 4,
      scaleY: 7,
      label: { text: "Label", align: "left", verticalAlign: "top" },
    });
    expect(nodeLabelLocalAnchor(node)).toEqual({
      x: LABEL_INSET_PX / 4,
      y: LABEL_INSET_PX / 7,
    });
  });

  it("maps SVG and canvas text attributes per design table", () => {
    expect(svgTextAnchor("left")).toBe("start");
    expect(svgTextAnchor("center")).toBe("middle");
    expect(svgTextAnchor("right")).toBe("end");
    expect(canvasTextAlign("left")).toBe("left");
    expect(canvasTextAlign("center")).toBe("center");
    expect(canvasTextAlign("right")).toBe("right");

    expect(svgDominantBaseline("above")).toBe("text-before-edge");
    expect(svgDominantBaseline("top")).toBe("text-before-edge");
    expect(svgDominantBaseline("middle")).toBe("middle");
    expect(svgDominantBaseline("bottom")).toBe("text-after-edge");
    expect(canvasTextBaseline("above")).toBe("top");
    expect(canvasTextBaseline("top")).toBe("top");
    expect(canvasTextBaseline("middle")).toBe("middle");
    expect(canvasTextBaseline("bottom")).toBe("bottom");
  });
});

describe("Property 3: Alignment defaults preserve legacy rendering", () => {
  it("labels without alignment fields anchor at center/middle", () => {
    fc.assert(
      fc.property(fc.integer({ min: 20, max: 400 }), fc.integer({ min: 20, max: 400 }), (w, h) => {
        const node = nodeWithLabel(w, h);
        expect(nodeLabelLocalAnchor(node)).toEqual({ x: w / 2, y: h / 2 });
      }),
    );
  });
});

describe("Property 4: Nine alignment combinations", () => {
  it("local anchors and renderer attributes match the mapping table", () => {
    const horizontals = ["left", "center", "right"] as const;
    const verticals = ["top", "middle", "bottom"] as const;
    fc.assert(
      fc.property(
        fc.constantFrom(...horizontals),
        fc.constantFrom(...verticals),
        fc.integer({ min: 40, max: 200 }),
        fc.integer({ min: 40, max: 200 }),
        (align, verticalAlign, width, height) => {
          const node = nodeWithLabel(width, height, { align, verticalAlign });
          const anchor = nodeLabelLocalAnchor(node);
          let expectedX: number;
          switch (align) {
            case "left":
              expectedX = LABEL_INSET_PX;
              break;
            case "right":
              expectedX = width - LABEL_INSET_PX;
              break;
            default:
              expectedX = width / 2;
          }
          let expectedY: number;
          switch (verticalAlign) {
            case "top":
              expectedY = LABEL_INSET_PX;
              break;
            case "bottom":
              expectedY = height - LABEL_INSET_PX;
              break;
            default:
              expectedY = height / 2;
          }
          expect(anchor).toEqual({ x: expectedX, y: expectedY });
          expect(svgTextAnchor(align)).toBe(
            align === "left" ? "start" : align === "right" ? "end" : "middle",
          );
          expect(canvasTextAlign(align)).toBe(align === "center" ? "center" : align);
        },
      ),
    );
  });
});

describe("non-scaling typography helpers", () => {
  it("compensates local font size and stroke width for node scale", () => {
    expect(localLabelFontSize(12, 2, 2)).toBe(6);
    expect(localStrokeWidth(2, 2, 2)).toBe(1);
    expect(localLabelFontSize(12, 1, 1)).toBe(12);
  });

  it("returns the inverse node scale for label counter-transforms", () => {
    expect(labelCounterScale(2, 2)).toEqual({ scaleX: 0.5, scaleY: 0.5 });
    expect(labelCounterScale(0.5, 1)).toEqual({ scaleX: 2, scaleY: 1 });
    expect(labelCounterScale(1, 1)).toEqual({ scaleX: 1, scaleY: 1 });
  });
});
