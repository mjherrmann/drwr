import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store";
import { asNodeId } from "../types";
import { LABEL_INSET_PX, LABEL_OUTSIDE_GAP_PX, labelTopBearingPx } from "./labelPlacement";
import {
  LABEL_LINE_HEIGHT_RATIO,
  labelContentHeight,
  labelLineHeight,
  layoutNodeLabelBlock,
  nodeLabelEditorClientBox,
  wrapLabelText,
} from "./labelLayout";

const CHAR_WIDTH = 8;

function fixedMeasure(text: string): number {
  return text.length * CHAR_WIDTH;
}

function nodeWithText(
  text: string,
  width: number,
  height: number,
  label?: {
    align?: "left" | "center" | "right";
    verticalAlign?: "above" | "top" | "middle" | "bottom";
    verticalAdjust?: number;
  },
) {
  return createNodeRecord({
    id: asNodeId("n1"),
    type: "square",
    bounds: { x: 0, y: 0, width, height },
    label: { text, ...label },
  });
}

describe("wrapLabelText", () => {
  it("returns a single line when text fits", () => {
    expect(wrapLabelText("Hello", 100, fixedMeasure)).toEqual(["Hello"]);
  });

  it("wraps words onto multiple lines within maxWidth", () => {
    const lines = wrapLabelText("Hello world again", 40, fixedMeasure);
    expect(lines).toEqual(["Hello", "world", "again"]);
  });

  it("breaks long tokens when a single word exceeds maxWidth", () => {
    const lines = wrapLabelText("abcdefghij", 24, fixedMeasure);
    expect(lines).toEqual(["abc", "def", "ghi", "j"]);
  });

  it("preserves explicit newlines", () => {
    expect(wrapLabelText("Line one\nLine two", 200, fixedMeasure)).toEqual([
      "Line one",
      "Line two",
    ]);
  });
});

describe("layoutNodeLabelBlock", () => {
  it("vertically centers a single line when it fits", () => {
    const node = nodeWithText("Hi", 100, 80);
    const fontSize = 12;
    const layout = layoutNodeLabelBlock(node, fontSize, fixedMeasure);

    expect(layout.lines).toEqual(["Hi"]);
    expect(layout.startY).toBe((80 - fontSize) / 2);
    expect(layout.contentHeight).toBe(fontSize);
    expect(layout.overflowsVertically).toBe(false);
  });

  it("keeps middle centering when wrapped content overflows vertically", () => {
    const text = "one two three four five six seven eight nine ten";
    const node = nodeWithText(text, 40, 30);
    const fontSize = 12;
    const layout = layoutNodeLabelBlock(node, fontSize, fixedMeasure);

    expect(layout.lines.length).toBeGreaterThan(2);
    expect(layout.overflowsVertically).toBe(true);
    expect(layout.startY).toBe((30 - layout.contentHeight) / 2);
  });

  it("respects bottom alignment when content fits", () => {
    const node = nodeWithText("Hi", 100, 80, { verticalAlign: "bottom" });
    const fontSize = 12;
    const layout = layoutNodeLabelBlock(node, fontSize, fixedMeasure);

    expect(layout.startY).toBe(80 - LABEL_INSET_PX - fontSize);
  });

  it("places outside-top labels with outside gap above the shape, flush horizontally", () => {
    const fontSize = 12;
    for (const align of ["left", "center", "right"] as const) {
      const layout = layoutNodeLabelBlock(
        nodeWithText("Hi", 100, 80, { align, verticalAlign: "above" }),
        fontSize,
        fixedMeasure,
      );
      expect(layout.startY).toBe(-LABEL_OUTSIDE_GAP_PX - fontSize);
      expect(layout.overflowsVertically).toBe(false);
      if (align === "left") expect(layout.x).toBe(0);
      if (align === "center") expect(layout.x).toBe(50);
      if (align === "right") expect(layout.x).toBe(100);
    }
  });

  it("raises outside-top when measured ink extends below the em box", () => {
    const fontSize = 12;
    const tallInk = 20;
    const layout = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { verticalAlign: "above" }),
      fontSize,
      {
        measureWidth: fixedMeasure,
        measureLineInkHeight: () => tallInk,
      },
    );
    expect(layout.contentHeight).toBe(tallInk);
    expect(layout.startY).toBe(-LABEL_OUTSIDE_GAP_PX - tallInk);
  });

  it("applies verticalAdjust as a world-space nudge on startY", () => {
    const fontSize = 12;
    const base = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { verticalAlign: "above" }),
      fontSize,
      fixedMeasure,
    );
    const nudged = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { verticalAlign: "above", verticalAdjust: -4 }),
      fontSize,
      fixedMeasure,
    );
    expect(nudged.startY).toBe(base.startY - 4);
  });

  it("grows outside-top multi-line blocks upward, keeping the gap to the shape", () => {
    const text = "one two three four";
    const layout = layoutNodeLabelBlock(
      nodeWithText(text, 40, 80, { verticalAlign: "above" }),
      12,
      fixedMeasure,
    );
    expect(layout.lines.length).toBeGreaterThan(1);
    expect(layout.startY).toBe(-LABEL_OUTSIDE_GAP_PX - layout.contentHeight);
    expect(layout.overflowsVertically).toBe(false);
  });

  it("keeps inside-top first line pinned when text wraps", () => {
    const fontSize = 12;
    const oneLine = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { verticalAlign: "top" }),
      fontSize,
      fixedMeasure,
    );
    const wrapped = layoutNodeLabelBlock(
      nodeWithText("one two three four", 40, 80, { verticalAlign: "top" }),
      fontSize,
      fixedMeasure,
    );
    expect(wrapped.lines.length).toBeGreaterThan(1);
    expect(oneLine.startY).toBe(LABEL_INSET_PX - labelTopBearingPx(fontSize));
    expect(wrapped.startY).toBe(oneLine.startY);
  });

  it("optically aligns inside-top ink with the same inset as left", () => {
    const fontSize = 12;
    const layout = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { align: "left", verticalAlign: "top" }),
      fontSize,
      fixedMeasure,
    );
    // Em-box startY is above the inset by the top bearing so glyph ink sits
    // near LABEL_INSET_PX — matching layout.x on the left edge.
    expect(layout.x).toBe(LABEL_INSET_PX);
    expect(layout.startY).toBe(LABEL_INSET_PX - labelTopBearingPx(fontSize));
    expect(layout.startY).toBeLessThan(layout.x);
  });

  it("uses horizontal inset anchors only for edge alignment", () => {
    const left = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { align: "left" }),
      12,
      fixedMeasure,
    );
    const center = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { align: "center" }),
      12,
      fixedMeasure,
    );
    const right = layoutNodeLabelBlock(
      nodeWithText("Hi", 100, 80, { align: "right" }),
      12,
      fixedMeasure,
    );

    expect(left.x).toBe(LABEL_INSET_PX);
    expect(center.x).toBe(50);
    expect(right.x).toBe(100 - LABEL_INSET_PX);
  });

  it("does not shrink wrap width for center alignment", () => {
    const narrow = "Hello world again";
    const centered = layoutNodeLabelBlock(
      nodeWithText(narrow, 60, 80, { align: "center", verticalAlign: "middle" }),
      12,
      fixedMeasure,
    );
    const leftAligned = layoutNodeLabelBlock(
      nodeWithText(narrow, 60, 80, { align: "left", verticalAlign: "middle" }),
      12,
      fixedMeasure,
    );

    // Left loses one grid of wrap width, so it wraps at least as much.
    expect(leftAligned.lines.length).toBeGreaterThanOrEqual(centered.lines.length);
  });

  it("keeps a fixed world-space inset when the node is scaled", () => {
    const node = createNodeRecord({
      id: asNodeId("scaled"),
      type: "square",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      scaleX: 4,
      scaleY: 7,
      label: { text: "Hi", align: "left", verticalAlign: "top" },
    });
    const layout = layoutNodeLabelBlock(node, 12, fixedMeasure);

    expect(layout.x).toBe(LABEL_INSET_PX / 4);
    expect(layout.startY).toBe((LABEL_INSET_PX - labelTopBearingPx(12)) / 7);
  });

  it("wraps against visual width when the node is squashed horizontally", () => {
    const node = createNodeRecord({
      id: asNodeId("squash"),
      type: "square",
      bounds: { x: 0, y: 0, width: 100, height: 80 },
      scaleX: 0.5,
      scaleY: 1,
      label: { text: "Hello world again" },
    });
    const unscaled = layoutNodeLabelBlock(
      nodeWithText("Hello world again", 100, 80),
      12,
      fixedMeasure,
    );
    const squashed = layoutNodeLabelBlock(node, 12, fixedMeasure);

    expect(squashed.lines.length).toBeGreaterThan(unscaled.lines.length);
    expect(squashed.x).toBe(50);
  });
});

describe("labelLineHeight", () => {
  it("scales font size by the line-height ratio", () => {
    expect(labelLineHeight(10)).toBe(10 * LABEL_LINE_HEIGHT_RATIO);
  });
});

describe("labelContentHeight", () => {
  it("uses font size for a single line and line gaps between lines", () => {
    expect(labelContentHeight(0, 12)).toBe(0);
    expect(labelContentHeight(1, 12)).toBe(12);
    expect(labelContentHeight(2, 12)).toBe(12 + labelLineHeight(12));
  });
});

describe("nodeLabelEditorClientBox", () => {
  it("maps wrapped block origin and width into screen space", () => {
    const node = createNodeRecord({
      id: asNodeId("n1"),
      type: "square",
      bounds: { x: 100, y: 50, width: 80, height: 80 },
      label: { text: "Hello world again" },
    });
    const viewport = { panX: 0, panY: 0, zoom: 2 };
    const box = nodeLabelEditorClientBox(node, 12, viewport, { left: 10, top: 20 }, fixedMeasure);

    expect(box.width).toBe(80 * 2);
    expect(box.fontSize).toBe(24);
    expect(box.lineHeight).toBe(labelLineHeight(12) * 2);
    expect(box.clientX).toBe(10 + 100 * 2);
    expect(box.contentHeight).toBeGreaterThan(box.lineHeight);
    expect(box.horizontalAlign).toBe("center");
  });
});
