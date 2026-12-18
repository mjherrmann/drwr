import { describe, expect, it } from "vitest";

import { asConnectorId, type ConnectorCrossingPathInput, type Point } from "@drwr/core";

import {
  applyDecoratedStrokeCanvas,
  decoratedStrokeToSvgPath,
  prepareConnectorCrossings,
  prepareConnectorDrawPass,
} from "./batchDraw";
import { jumpRadius } from "./config";

function crossingDoc(mode: "none" | "jump" | "gap") {
  return {
    defaults: {
      fill: "#fff",
      stroke: "#000",
      strokeWidth: 1,
      labelFontSize: 12,
        labelFontFamily: "sans-serif",
      labelFontWeight: 400,
      labelColor: "#000",
      connectorCrossing: mode,
    },
  };
}

function pathInput(
  points: readonly Point[],
  strokeWidth: number,
  zIndex: number,
  documentIndex: number,
): ConnectorCrossingPathInput {
  return { points, strokeWidth, zIndex, documentIndex };
}

describe("prepareConnectorCrossings / batchDraw", () => {
  const lowerId = asConnectorId("lower");
  const upperId = asConnectorId("upper");
  const paths = new Map([
    [
      lowerId,
      pathInput(
        [
          { x: 0, y: 50 },
          { x: 100, y: 50 },
        ],
        1,
        0,
        0,
      ),
    ],
    [
      upperId,
      pathInput(
        [
          { x: 50, y: 0 },
          { x: 50, y: 100 },
        ],
        1,
        1,
        1,
      ),
    ],
  ]);

  it("jump decorates overpass (higher z); gap decorates underpass (lower z)", () => {
    const jump = prepareConnectorCrossings(crossingDoc("jump"), paths);
    expect(jump.has(upperId)).toBe(true);
    expect(jump.has(lowerId)).toBe(false);
    expect(jump.get(upperId)!.opcodes.some((op) => op.op === "arc")).toBe(true);

    const gap = prepareConnectorCrossings(crossingDoc("gap"), paths);
    expect(gap.has(lowerId)).toBe(true);
    expect(gap.has(upperId)).toBe(false);
  });

  it("assigns jump by zIndex, not document insertion order", () => {
    // Created first in the map / lower documentIndex, but higher z → overpass jump.
    const earlyHigh = asConnectorId("early-high");
    const lateLow = asConnectorId("late-low");
    const byZ = new Map([
      [
        earlyHigh,
        pathInput(
          [
            { x: 0, y: 50 },
            { x: 100, y: 50 },
          ],
          1,
          5,
          0,
        ),
      ],
      [
        lateLow,
        pathInput(
          [
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
          1,
          1,
          1,
        ),
      ],
    ]);

    const jump = prepareConnectorCrossings(crossingDoc("jump"), byZ);
    expect(jump.has(earlyHigh)).toBe(true);
    expect(jump.has(lateLow)).toBe(false);

    const gap = prepareConnectorCrossings(crossingDoc("gap"), byZ);
    expect(gap.has(lateLow)).toBe(true);
    expect(gap.has(earlyHigh)).toBe(false);
  });

  it("swapping zIndex moves which connector gets the jump", () => {
    const a = asConnectorId("a");
    const b = asConnectorId("b");
    const horizontal = [
      { x: 0, y: 50 },
      { x: 100, y: 50 },
    ];
    const vertical = [
      { x: 50, y: 0 },
      { x: 50, y: 100 },
    ];

    const before = prepareConnectorCrossings(
      crossingDoc("jump"),
      new Map([
        [a, pathInput(horizontal, 1, 0, 0)],
        [b, pathInput(vertical, 1, 1, 1)],
      ]),
    );
    expect(before.has(b)).toBe(true);
    expect(before.has(a)).toBe(false);

    // Bring A to front (higher z) — A should now carry the jump.
    const after = prepareConnectorCrossings(
      crossingDoc("jump"),
      new Map([
        [a, pathInput(horizontal, 1, 2, 0)],
        [b, pathInput(vertical, 1, 1, 1)],
      ]),
    );
    expect(after.has(a)).toBe(true);
    expect(after.has(b)).toBe(false);
  });

  it("prepareConnectorDrawPass attaches decorations alongside paths", () => {
    const pathMap = new Map([
      [
        lowerId,
        {
          path: { svgPath: "M 0 50 L 100 50", points: paths.get(lowerId)!.points },
          strokeWidth: 1,
        },
      ],
      [
        upperId,
        {
          path: { svgPath: "M 50 0 L 50 100", points: paths.get(upperId)!.points },
          strokeWidth: 1,
        },
      ],
    ]);
    const prepared = prepareConnectorDrawPass(crossingDoc("jump"), pathMap);
    expect(prepared).toHaveLength(2);
    expect(prepared.find((p) => p.connectorId === upperId)?.decoratedStroke).not.toBeNull();
    expect(prepared.find((p) => p.connectorId === lowerId)?.decoratedStroke).toBeNull();
  });

  it("applyDecoratedStrokeCanvas emits move/line/arc", () => {
    const decorated = prepareConnectorCrossings(crossingDoc("jump"), paths).get(upperId)!;
    const calls: string[] = [];
    const ctx = {
      moveTo: () => calls.push("moveTo"),
      lineTo: () => calls.push("lineTo"),
      arc: () => calls.push("arc"),
    } as unknown as CanvasRenderingContext2D;
    applyDecoratedStrokeCanvas(ctx, decorated.opcodes);
    expect(calls).toContain("arc");
    expect(calls.some((c) => c === "moveTo" || c === "lineTo")).toBe(true);
  });

  it("decoratedStrokeToSvgPath includes arc commands for jump", () => {
    const decorated = prepareConnectorCrossings(crossingDoc("jump"), paths).get(upperId)!;
    const d = decoratedStrokeToSvgPath(decorated.opcodes);
    expect(d).toMatch(/A /);
    expect(d.startsWith("M ")).toBe(true);
  });

  it("uses jumpRadius-scale vertex exclusion via max stroke", () => {
    // Cross very near a vertex — should be excluded when exclusion ≈ jumpRadius(thick).
    const thick = 4;
    const r = jumpRadius(thick);
    const near = new Map([
      [
        lowerId,
        pathInput(
          [
            { x: 0, y: 0 },
            { x: 50, y: 0 },
            { x: 50, y: 100 },
          ],
          thick,
          0,
          0,
        ),
      ],
      [
        upperId,
        pathInput(
          [
            { x: 50 - 10, y: r / 2 },
            { x: 50 + 10, y: r / 2 },
          ],
          1,
          1,
          1,
        ),
      ],
    ]);
    expect(prepareConnectorCrossings(crossingDoc("jump"), near).size).toBe(0);
  });
});
