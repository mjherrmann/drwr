import { describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  DefaultHitTester,
  asConnectorId,
  asNodeId,
  prepareConnectorCrossingStrokes,
  type ConnectorCrossingMode,
  type ConnectorRecord,
  type DiagramDocument,
} from "@drwr/core";

import { jumpRadius } from "./config";
import { decorateConnectorStroke } from "./decorate";
import { detectProperCrossings } from "./detect";
import {
  applyDecoratedStrokeCanvas,
  decoratedStrokeToSvgPath,
  prepareConnectorCrossings,
} from "./batchDraw";
import {
  connectorRecord,
  makeConnectorRegistry,
  makeDocument,
  makeNodeRegistry,
  squareNode,
} from "../testUtils";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const CROSSING_POINT_EPSILON = 1e-6;

function defaultsDoc(mode: ConnectorCrossingMode) {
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

function thickStyle(connector: ConnectorRecord, strokeWidth: number): ConnectorRecord {
  return {
    ...connector,
    style: { ...connector.style, strokeWidth },
  };
}

/** Four squares whose east–west and north–south straights cross at (140, 140). */
function crossingFixtureDoc(
  mode: ConnectorCrossingMode,
  strokeWidth = 4,
): DiagramDocument {
  const nodes = [
    squareNode("left", { x: 0, y: 100, width: 80, height: 80 }),
    squareNode("right", { x: 200, y: 100, width: 80, height: 80 }),
    squareNode("top", { x: 100, y: 0, width: 80, height: 80 }),
    squareNode("bottom", { x: 100, y: 200, width: 80, height: 80 }),
  ];
  const horizontal = {
    ...thickStyle(
      connectorRecord(
        { nodeId: asNodeId("left"), portId: "east" },
        { nodeId: asNodeId("right"), portId: "west" },
        "straight",
        [],
        "lower",
      ),
      strokeWidth,
    ),
    zIndex: 0,
  };
  const vertical = {
    ...thickStyle(
      connectorRecord(
        { nodeId: asNodeId("top"), portId: "south" },
        { nodeId: asNodeId("bottom"), portId: "north" },
        "straight",
        [],
        "upper",
      ),
      strokeWidth,
    ),
    zIndex: 1,
  };
  const doc = makeDocument(nodes, [horizontal, vertical]);
  return {
    ...doc,
    defaults: { ...doc.defaults!, connectorCrossing: mode },
  };
}

function recordCanvasOps(opcodes: Parameters<typeof applyDecoratedStrokeCanvas>[1]): string[] {
  const calls: string[] = [];
  const ctx = {
    moveTo: () => calls.push("moveTo"),
    lineTo: () => calls.push("lineTo"),
    arc: () => calls.push("arc"),
  } as unknown as CanvasRenderingContext2D;
  applyDecoratedStrokeCanvas(ctx, opcodes);
  return calls;
}

function pathInput(
  points: readonly { readonly x: number; readonly y: number }[],
  strokeWidth: number,
  zIndex: number,
  documentIndex: number,
) {
  return { points, strokeWidth, zIndex, documentIndex };
}

describe("crossing properties", () => {
  it("Property 1: mode none is identity (no decoration)", () => {
    fc.assert(
      fc.property(finite(20, 180), (s) => {
        const points = [
          { x: 0, y: 50 },
          { x: 200, y: 50 },
        ];
        expect(
          decorateConnectorStroke(points, [{ s, role: "upper" }], "none", 1),
        ).toBeNull();
      }),
    );

    const paths = new Map([
      [
        asConnectorId("lower"),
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
        asConnectorId("upper"),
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
    expect(prepareConnectorCrossings(defaultsDoc("none"), paths).size).toBe(0);
  });

  it("Property 2: only proper crossings decorate (shared endpoint / collinear ignored)", () => {
    const exclusion = jumpRadius(1);

    expect(
      detectProperCrossings(
        [
          {
            id: asConnectorId("a"),
            points: [
              { x: 0, y: 0 },
              { x: 100, y: 0 },
            ],
          },
          {
            id: asConnectorId("b"),
            points: [
              { x: 50, y: 0 },
              { x: 50, y: 50 },
            ],
          },
        ],
        { vertexExclusion: exclusion },
      ),
    ).toHaveLength(0);

    expect(
      detectProperCrossings(
        [
          {
            id: asConnectorId("a"),
            points: [
              { x: 0, y: 0 },
              { x: 100, y: 0 },
            ],
          },
          {
            id: asConnectorId("b"),
            points: [
              { x: 40, y: 0 },
              { x: 140, y: 0 },
            ],
          },
        ],
        { vertexExclusion: exclusion },
      ),
    ).toHaveLength(0);

    fc.assert(
      fc.property(finite(30, 70), finite(30, 70), (cx, cy) => {
        const events = detectProperCrossings(
          [
            {
              id: asConnectorId("h"),
              points: [
                { x: 0, y: cy },
                { x: 100, y: cy },
              ],
            },
            {
              id: asConnectorId("v"),
              points: [
                { x: cx, y: 0 },
                { x: cx, y: 100 },
              ],
            },
          ],
          { vertexExclusion: 1 },
        );
        expect(events.length).toBe(1);

        const paths = new Map([
          [
            asConnectorId("h"),
            pathInput(
              [
                { x: 0, y: cy },
                { x: 100, y: cy },
              ],
              1,
              0,
              0,
            ),
          ],
          [
            asConnectorId("v"),
            pathInput(
              [
                { x: cx, y: 0 },
                { x: cx, y: 100 },
              ],
              1,
              1,
              1,
            ),
          ],
        ]);
        for (const mode of ["jump", "gap"] as const) {
          expect(prepareConnectorCrossings(defaultsDoc(mode), paths).size).toBeGreaterThanOrEqual(1);
        }
      }),
    );
  });

  it("Property 3: upper/lower follow paint order (zIndex)", () => {
    fc.assert(
      fc.property(finite(25, 75), finite(25, 75), (cx, cy) => {
        const underId = asConnectorId("under");
        const overId = asConnectorId("over");
        // Insertion order is opposite of z-order: under is added second.
        const paths = new Map([
          [
            overId,
            pathInput(
              [
                { x: 0, y: cy },
                { x: 100, y: cy },
              ],
              1,
              10,
              0,
            ),
          ],
          [
            underId,
            pathInput(
              [
                { x: cx, y: 0 },
                { x: cx, y: 100 },
              ],
              1,
              1,
              1,
            ),
          ],
        ]);

        const jump = prepareConnectorCrossings(defaultsDoc("jump"), paths);
        expect(jump.has(overId)).toBe(true);
        expect(jump.has(underId)).toBe(false);
        expect(jump.get(overId)!.opcodes.some((op) => op.op === "arc")).toBe(true);

        const gap = prepareConnectorCrossings(defaultsDoc("gap"), paths);
        expect(gap.has(underId)).toBe(true);
        expect(gap.has(overId)).toBe(false);
        expect(
          gap.get(underId)!.opcodes.filter((op) => op.op === "move").length,
        ).toBeGreaterThanOrEqual(2);
      }),
    );
  });

  it("Property 6: Canvas/SVG parity on crossing points and treatments", () => {
    fc.assert(
      fc.property(finite(30, 70), finite(30, 70), (cx, cy) => {
        const lowerId = asConnectorId("lower");
        const upperId = asConnectorId("upper");
        const samples = [
          {
            id: lowerId,
            points: [
              { x: 0, y: cy },
              { x: 100, y: cy },
            ],
          },
          {
            id: upperId,
            points: [
              { x: cx, y: 0 },
              { x: cx, y: 100 },
            ],
          },
        ];
        const events = detectProperCrossings(samples, { vertexExclusion: 1 });
        expect(events).toHaveLength(1);
        expect(Math.abs(events[0]!.point.x - cx)).toBeLessThanOrEqual(CROSSING_POINT_EPSILON);
        expect(Math.abs(events[0]!.point.y - cy)).toBeLessThanOrEqual(CROSSING_POINT_EPSILON);
        expect(events[0]!.lowerId).toBe(lowerId);
        expect(events[0]!.upperId).toBe(upperId);

        const paths = new Map([
          [lowerId, pathInput(samples[0]!.points, 1, 0, 0)],
          [upperId, pathInput(samples[1]!.points, 1, 1, 1)],
        ]);

        const jump = prepareConnectorCrossings(defaultsDoc("jump"), paths);
        expect(jump.has(upperId)).toBe(true);
        expect(jump.has(lowerId)).toBe(false);
        const jumpOps = jump.get(upperId)!.opcodes;
        expect(jumpOps.some((op) => op.op === "arc")).toBe(true);
        // Same opcode list drives both backends.
        expect(decoratedStrokeToSvgPath(jumpOps)).toMatch(/A /);
        expect(recordCanvasOps(jumpOps)).toContain("arc");

        const gap = prepareConnectorCrossings(defaultsDoc("gap"), paths);
        expect(gap.has(lowerId)).toBe(true);
        expect(gap.has(upperId)).toBe(false);
        const gapOps = gap.get(lowerId)!.opcodes;
        const moveCount = gapOps.filter((op) => op.op === "move").length;
        expect(moveCount).toBeGreaterThanOrEqual(2);
        expect(decoratedStrokeToSvgPath(gapOps).match(/\bM /g)?.length ?? 0).toBe(
          moveCount,
        );
        expect(recordCanvasOps(gapOps).filter((c) => c === "moveTo")).toHaveLength(moveCount);
      }),
    );

    // Surfaces share prepareConnectorCrossingStrokes — one map for Canvas and SVG.
    const nodeRegistry = makeNodeRegistry();
    const connectorRegistry = makeConnectorRegistry();
    connectorRegistry.setPrepareConnectorCrossings(prepareConnectorCrossings);
    for (const mode of ["jump", "gap"] as const) {
      const doc = crossingFixtureDoc(mode);
      const prepared = prepareConnectorCrossingStrokes({
        document: doc,
        nodeRegistry,
        connectorRegistry,
      });
      expect(prepared).toBeDefined();
      if (mode === "jump") {
        expect(prepared!.has(asConnectorId("upper"))).toBe(true);
        expect(prepared!.has(asConnectorId("lower"))).toBe(false);
        const ops = prepared!.get(asConnectorId("upper"))!.opcodes;
        expect(decoratedStrokeToSvgPath(ops)).toMatch(/A /);
        expect(recordCanvasOps(ops)).toContain("arc");
      } else {
        expect(prepared!.has(asConnectorId("lower"))).toBe(true);
        expect(prepared!.has(asConnectorId("upper"))).toBe(false);
        const ops = prepared!.get(asConnectorId("lower"))!.opcodes;
        const moves = ops.filter((op) => op.op === "move").length;
        expect(moves).toBeGreaterThanOrEqual(2);
        expect(decoratedStrokeToSvgPath(ops).match(/\bM /g)?.length ?? 0).toBe(moves);
        expect(recordCanvasOps(ops).filter((c) => c === "moveTo")).toHaveLength(moves);
      }
    }
  });

  it("Property 7: hit-test ignores decoration (uses undecorated path.points)", () => {
    const nodeRegistry = makeNodeRegistry();
    const connectorRegistry = makeConnectorRegistry();
    connectorRegistry.setPrepareConnectorCrossings(prepareConnectorCrossings);
    const hitTester = new DefaultHitTester(nodeRegistry, connectorRegistry);

    const strokeWidth = 4;
    const jumpDoc = crossingFixtureDoc("jump", strokeWidth);
    const prepared = prepareConnectorCrossingStrokes({
      document: jumpDoc,
      nodeRegistry,
      connectorRegistry,
    });
    expect(prepared?.has(asConnectorId("upper"))).toBe(true);
    const arc = prepared!.get(asConnectorId("upper"))!.opcodes.find((op) => op.op === "arc");
    expect(arc).toBeDefined();
    if (arc === undefined || arc.op !== "arc") throw new Error("expected jump arc");

    // Sample a point on the jump bulge that is not on either chord (avoid the
    // axis-aligned equator where the lower connector still runs).
    const probeAngle = arc.startAngle + Math.PI / 4;
    const onJumpArc = {
      x: arc.center.x + arc.radius * Math.cos(probeAngle),
      y: arc.center.y + arc.radius * Math.sin(probeAngle),
    };
    const onChord = { x: arc.center.x, y: arc.center.y };

    const modes: ConnectorCrossingMode[] = ["none", "jump", "gap"];
    const resultsByMode = modes.map((mode) => {
      const doc = crossingFixtureDoc(mode, strokeWidth);
      return {
        onChord: hitTester.hitTest(onChord, doc),
        onJumpArc: hitTester.hitTest(onJumpArc, doc),
      };
    });

    for (const result of resultsByMode) {
      // Chord still hits even when gap would visually clear that segment.
      expect(result.onChord).toEqual({
        kind: "connector",
        connectorId: asConnectorId("upper"),
      });
      // Jump arc geometry is draw-only — picking near the bulge misses.
      expect(result.onJumpArc).toBeNull();
    }

    // Mode must not change hit outcomes.
    for (let i = 1; i < resultsByMode.length; i += 1) {
      expect(resultsByMode[i]).toEqual(resultsByMode[0]);
    }
  });
});
