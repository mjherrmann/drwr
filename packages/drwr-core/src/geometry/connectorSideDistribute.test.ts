import { describe, expect, it } from "vitest";

import { encodeOutlineEdgePortId, encodeParametricPortId } from "../ports/parametricPortId";
import { createNodeRecord } from "../store/factories";
import { asConnectorId, asNodeId, type ConnectorRecord } from "../types";
import {
  buildConnectorSideGroups,
  clampSideDistributeLevel,
  clampSideInset,
  computeConnectorSideDistributePatches,
  DEFAULT_SIDE_DISTRIBUTE_LEVEL,
  DEFAULT_SIDE_INSET,
  evenSideParameters,
  hasConnectorSideGroup,
  MAX_SIDE_INSET,
  SIDE_DISTRIBUTE_EVEN_LEVEL,
  SIDE_DISTRIBUTE_MAX_LEVEL,
  SIDE_DISTRIBUTE_MIN_LEVEL,
  sideAndTFromPortId,
  sideDistributeParameters,
  sidesAndTFromPortId,
} from "./connectorSideDistribute";

const NODE_A = asNodeId("a");
const NODE_B = asNodeId("b");

function connector(
  id: string,
  sourcePort: string | undefined,
  targetPort: string | undefined,
  sourceNode: typeof NODE_A | typeof NODE_B = NODE_A,
  targetNode: typeof NODE_A | typeof NODE_B = NODE_B,
): ConnectorRecord {
  return {
    id: asConnectorId(id),
    type: "line",
    source:
      sourcePort === undefined ? { kind: "port" as const, nodeId: sourceNode } : { kind: "port" as const, nodeId: sourceNode, portId: sourcePort },
    target:
      targetPort === undefined ? { kind: "port" as const, nodeId: targetNode } : { kind: "port" as const, nodeId: targetNode, portId: targetPort },
    routing: "orthogonal",
    waypoints: [],
    zIndex: 0,
    style: {
      stroke: "#000",
      strokeWidth: 1,
      strokeDasharray: "solid",
      opacity: 1,
    },
  };
}

describe("sideAndTFromPortId", () => {
  it("maps parametric port ids", () => {
    expect(sideAndTFromPortId("p:n:0.25")).toEqual({ side: "n", t: 0.25 });
    expect(sideAndTFromPortId("p:e:0")).toEqual({ side: "e", t: 0 });
    expect(sideAndTFromPortId("p:w:1")).toEqual({ side: "w", t: 1 });
  });

  it("maps named cardinals to midpoint", () => {
    expect(sideAndTFromPortId("north")).toEqual({ side: "n", t: 0.5 });
    expect(sideAndTFromPortId("east")).toEqual({ side: "e", t: 0.5 });
    expect(sideAndTFromPortId("south")).toEqual({ side: "s", t: 0.5 });
    expect(sideAndTFromPortId("west")).toEqual({ side: "w", t: 0.5 });
  });

  it("maps legacy quarter ids", () => {
    expect(sideAndTFromPortId("n-q1")).toEqual({ side: "n", t: 0.25 });
    expect(sideAndTFromPortId("n-q2")).toEqual({ side: "n", t: 0.75 });
    expect(sideAndTFromPortId("e-q1")).toEqual({ side: "e", t: 0.25 });
    expect(sideAndTFromPortId("s-q2")).toEqual({ side: "s", t: 0.75 });
    expect(sideAndTFromPortId("w-q1")).toEqual({ side: "w", t: 0.25 });
  });

  it("maps corners onto both adjacent sides", () => {
    expect(sidesAndTFromPortId("nw")).toEqual([
      { side: "n", t: 0 },
      { side: "w", t: 0 },
    ]);
    expect(sidesAndTFromPortId("ne")).toEqual([
      { side: "n", t: 1 },
      { side: "e", t: 0 },
    ]);
    expect(sidesAndTFromPortId("se")).toEqual([
      { side: "s", t: 1 },
      { side: "e", t: 1 },
    ]);
    expect(sidesAndTFromPortId("sw")).toEqual([
      { side: "s", t: 0 },
      { side: "w", t: 1 },
    ]);
    expect(sideAndTFromPortId("nw")).toEqual({ side: "n", t: 0 });
  });

  it("returns empty / null for missing and unknown ids", () => {
    expect(sidesAndTFromPortId(undefined)).toEqual([]);
    expect(sidesAndTFromPortId("")).toEqual([]);
    expect(sidesAndTFromPortId("unknown")).toEqual([]);
    expect(sidesAndTFromPortId("p:x:0.5")).toEqual([]);
    expect(sideAndTFromPortId(undefined)).toBeNull();
    expect(sideAndTFromPortId("unknown")).toBeNull();
  });
});

describe("clampSideInset / evenSideParameters", () => {
  it("clamps inset to [0, MAX_SIDE_INSET]", () => {
    expect(clampSideInset(-1)).toBe(0);
    expect(clampSideInset(0)).toBe(0);
    expect(clampSideInset(0.2)).toBe(0.2);
    expect(clampSideInset(0.9)).toBe(MAX_SIDE_INSET);
    expect(clampSideInset(Number.NaN)).toBe(0);
  });

  it("places n=1 at usable-span midpoint", () => {
    expect(evenSideParameters(1, 0.1)).toEqual([0.5]);
    expect(evenSideParameters(1, 0)).toEqual([0.5]);
    expect(evenSideParameters(1, 0.45)).toEqual([0.5]);
  });

  it("places n≥2 with equal gaps including corner margins", () => {
    // inset 0: gaps corner→…→corner are all 1/(n+1)
    expect(evenSideParameters(2, 0)).toEqual([1 / 3, 2 / 3]);
    expect(evenSideParameters(3, 0)).toEqual([0.25, 0.5, 0.75]);

    const two = evenSideParameters(2, 0.1);
    const gap2 = 0.8 / 3;
    expect(two[0]).toBeCloseTo(0.1 + gap2, 10);
    expect(two[1]).toBeCloseTo(0.1 + 2 * gap2, 10);
    expect(two[0]! - 0.1).toBeCloseTo(two[1]! - two[0]!, 10);
    expect(0.9 - two[1]!).toBeCloseTo(two[1]! - two[0]!, 10);

    const four = evenSideParameters(4, 0.1);
    expect(four).toHaveLength(4);
    const gap4 = 0.8 / 5;
    expect(four[0]! - 0.1).toBeCloseTo(gap4, 10);
    expect(0.9 - four[3]!).toBeCloseTo(gap4, 10);
    for (let k = 0; k < 3; k++) {
      expect(four[k + 1]! - four[k]!).toBeCloseTo(gap4, 10);
    }
  });

  it("clamps inset before placement", () => {
    const ts = evenSideParameters(2, 0.9);
    const i = MAX_SIDE_INSET;
    const gap = (1 - 2 * i) / 3;
    expect(ts[0]).toBeCloseTo(i + gap, 10);
    expect(ts[1]).toBeCloseTo(i + 2 * gap, 10);
  });

  it("returns empty for n≤0", () => {
    expect(evenSideParameters(0, DEFAULT_SIDE_INSET)).toEqual([]);
    expect(evenSideParameters(-1, DEFAULT_SIDE_INSET)).toEqual([]);
  });
});

describe("sideDistributeParameters", () => {
  it("clamps level to [MIN, MAX]", () => {
    expect(clampSideDistributeLevel(-99)).toBe(SIDE_DISTRIBUTE_MIN_LEVEL);
    expect(clampSideDistributeLevel(99)).toBe(SIDE_DISTRIBUTE_MAX_LEVEL);
    expect(clampSideDistributeLevel(Number.NaN)).toBe(SIDE_DISTRIBUTE_EVEN_LEVEL);
    expect(clampSideDistributeLevel(1.6)).toBe(2);
  });

  it("starts widest with endpoints at corners", () => {
    expect(sideDistributeParameters(2, SIDE_DISTRIBUTE_MIN_LEVEL)).toEqual([0, 1]);
    expect(sideDistributeParameters(3, SIDE_DISTRIBUTE_MIN_LEVEL)).toEqual([0, 0.5, 1]);
  });

  it("level 0 matches classic even spacing", () => {
    expect(sideDistributeParameters(2, SIDE_DISTRIBUTE_EVEN_LEVEL)).toEqual(
      evenSideParameters(2, 0),
    );
    expect(sideDistributeParameters(4, 0)).toEqual(evenSideParameters(4, 0));
  });

  it("max level matches tight even-inset spacing", () => {
    const tight = sideDistributeParameters(2, SIDE_DISTRIBUTE_MAX_LEVEL);
    const expected = evenSideParameters(2, MAX_SIDE_INSET);
    expect(tight[0]).toBeCloseTo(expected[0]!, 10);
    expect(tight[1]).toBeCloseTo(expected[1]!, 10);
  });

  it("outer span shrinks as level increases from wide to tight", () => {
    const spans: number[] = [];
    for (
      let level = SIDE_DISTRIBUTE_MIN_LEVEL;
      level <= SIDE_DISTRIBUTE_MAX_LEVEL;
      level++
    ) {
      const ts = sideDistributeParameters(3, level);
      spans.push(ts[2]! - ts[0]!);
    }
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i]!).toBeLessThanOrEqual(spans[i - 1]! + 1e-12);
    }
    expect(spans[0]!).toBeCloseTo(1, 10);
    expect(spans[spans.length - 1]!).toBeLessThan(spans[0]!);
  });

  it("keeps n=1 at midpoint for every level", () => {
    expect(sideDistributeParameters(1, SIDE_DISTRIBUTE_MIN_LEVEL)).toEqual([0.5]);
    expect(sideDistributeParameters(1, 0)).toEqual([0.5]);
    expect(sideDistributeParameters(1, SIDE_DISTRIBUTE_MAX_LEVEL)).toEqual([0.5]);
  });
});

describe("buildConnectorSideGroups / hasConnectorSideGroup", () => {
  it("buckets both ends by (nodeId, side) and joins corners to both sides", () => {
    const connectors = [
      connector("c1", "north", "south"),
      connector("c2", "n-q1", "nw"),
      connector("c3", encodeParametricPortId("n", 0.8), "east"),
    ];
    const selection = {
      connectorIds: connectors.map((c) => c.id),
    };

    const groups = buildConnectorSideGroups(selection, connectors);
    expect(hasConnectorSideGroup(selection, connectors)).toBe(true);

    const northA = groups.find((g) => g.nodeId === NODE_A && g.side === "n");
    expect(northA?.members.map((m) => m.connectorId)).toEqual([
      asConnectorId("c1"),
      asConnectorId("c2"),
      asConnectorId("c3"),
    ]);

    // c2 target nw → south? no — nw on NODE_B joins n and w on B
    const northB = groups.find((g) => g.nodeId === NODE_B && g.side === "n");
    const westB = groups.find((g) => g.nodeId === NODE_B && g.side === "w");
    expect(northB?.members.map((m) => m.connectorId)).toEqual([asConnectorId("c2")]);
    expect(westB?.members.map((m) => m.connectorId)).toEqual([asConnectorId("c2")]);

    // c1 target south on B
    const southB = groups.find((g) => g.nodeId === NODE_B && g.side === "s");
    expect(southB?.members).toHaveLength(1);
    expect(southB?.members[0]?.role).toBe("target");
  });

  it("includes both ends of one connector in separate groups", () => {
    const connectors = [connector("c1", "west", "east")];
    const groups = buildConnectorSideGroups({ connectorIds: [asConnectorId("c1")] }, connectors);
    expect(groups).toHaveLength(2);
    expect(groups.map((g) => `${g.nodeId}:${g.side}`).sort()).toEqual(["a:w", "b:e"]);
  });

  it("when nodeIds are selected, only ends on those shapes join groups", () => {
    const connectors = [
      connector("c1", "n-q1", "s-q1"),
      connector("c2", "n-q2", "s-q2"),
    ];
    const selection = {
      connectorIds: connectors.map((c) => c.id),
      nodeIds: [NODE_A],
    };

    const groups = buildConnectorSideGroups(selection, connectors);
    expect(groups.map((g) => `${g.nodeId}:${g.side}`)).toEqual(["a:n"]);
    expect(groups[0]?.members).toHaveLength(2);

    const level = SIDE_DISTRIBUTE_EVEN_LEVEL;
    const patches = computeConnectorSideDistributePatches(selection, connectors, level);
    expect(patches.every((p) => p.role === "source")).toBe(true);
    expect(patches).toHaveLength(2);
    expect(
      patches.every(
        (p) => p.newEndpoint.kind === "port" && p.newEndpoint.nodeId === NODE_A,
      ),
    ).toBe(true);
  });

  it("forms side groups from corner-only selection", () => {
    expect(
      hasConnectorSideGroup(
        { connectorIds: [asConnectorId("c1")] },
        [connector("c1", "nw", "ne")],
      ),
    ).toBe(true);

    const groups = buildConnectorSideGroups(
      { connectorIds: [asConnectorId("c1")] },
      [connector("c1", "nw", "ne")],
    );
    // nw → a:n + a:w; ne → b:n + b:e
    expect(groups.map((g) => `${g.nodeId}:${g.side}`).sort()).toEqual([
      "a:n",
      "a:w",
      "b:e",
      "b:n",
    ]);
  });

  it("skips missing connectors and returns false when no groups", () => {
    expect(
      hasConnectorSideGroup({ connectorIds: [asConnectorId("missing")] }, []),
    ).toBe(false);
    expect(
      hasConnectorSideGroup(
        { connectorIds: [asConnectorId("c1")] },
        [connector("c1", undefined, undefined)],
      ),
    ).toBe(false);
  });
});

describe("computeConnectorSideDistributePatches", () => {
  it("produces multi-group patches and both-end membership", () => {
    const connectors = [
      connector("c1", "n-q1", "s-q1"),
      connector("c2", "n-q2", "s-q2"),
    ];
    const selection = { connectorIds: connectors.map((c) => c.id) };
    const level = SIDE_DISTRIBUTE_EVEN_LEVEL;
    const patches = computeConnectorSideDistributePatches(selection, connectors, level);
    const [t0, t1] = sideDistributeParameters(2, level);

    const byKey = new Map(
      patches.map((p) => [
        `${String(p.connectorId)}:${p.role}`,
        p.newEndpoint.kind === "port" ? p.newEndpoint.portId : undefined,
      ]),
    );
    expect(byKey.get("c1:source")).toBe(encodeParametricPortId("n", t0!));
    expect(byKey.get("c2:source")).toBe(encodeParametricPortId("n", t1!));
    expect(byKey.get("c1:target")).toBe(encodeParametricPortId("s", t0!));
    expect(byKey.get("c2:target")).toBe(encodeParametricPortId("s", t1!));
  });

  it("is a no-op when already spaced at the level", () => {
    const level = SIDE_DISTRIBUTE_EVEN_LEVEL;
    const [t0, t1] = sideDistributeParameters(2, level);
    const already = [
      connector(
        "c1",
        encodeParametricPortId("n", t0!),
        encodeParametricPortId("s", t0!),
      ),
      connector(
        "c2",
        encodeParametricPortId("n", t1!),
        encodeParametricPortId("s", t1!),
      ),
    ];
    const selection = { connectorIds: already.map((c) => c.id) };
    expect(computeConnectorSideDistributePatches(selection, already, level)).toEqual([]);
  });

  it("sorts by currentT with connectorId / role tie-break", () => {
    const connectors = [
      connector("c2", encodeParametricPortId("n", 0.5), "south"),
      connector("c1", encodeParametricPortId("n", 0.5), "south"),
    ];
    const level = SIDE_DISTRIBUTE_EVEN_LEVEL;
    const patches = computeConnectorSideDistributePatches(
      { connectorIds: connectors.map((c) => c.id) },
      connectors,
      level,
    );
    const [t0, t1] = sideDistributeParameters(2, level);
    const north = patches.filter((p) => p.role === "source");
    expect(north.map((p) => p.connectorId)).toEqual([asConnectorId("c1"), asConnectorId("c2")]);
    expect((north[0]?.newEndpoint.kind === "port" ? north[0].newEndpoint.portId : undefined)).toBe(encodeParametricPortId("n", t0!));
    expect((north[1]?.newEndpoint.kind === "port" ? north[1].newEndpoint.portId : undefined)).toBe(encodeParametricPortId("n", t1!));
  });

  it("keeps named corner ports fixed and only moves edge attachments", () => {
    const connectors = [
      connector("corner", "nw", "south"),
      connector("n-mid", encodeParametricPortId("n", 0.3), "south"),
      connector("w-only", encodeParametricPortId("w", 0.3), "east"),
    ];
    const selection = { connectorIds: connectors.map((c) => c.id) };
    const patches = computeConnectorSideDistributePatches(
      selection,
      connectors,
      DEFAULT_SIDE_DISTRIBUTE_LEVEL,
    );

    // Corner stays nw — no patch for that endpoint (preserves diagonal outward).
    expect(
      patches.some(
        (p) => p.connectorId === asConnectorId("corner") && p.role === "source",
      ),
    ).toBe(false);

    // One movable on north → midpoint; one movable on west → midpoint.
    const nMid = patches.find(
      (p) => p.connectorId === asConnectorId("n-mid") && p.role === "source",
    );
    expect((nMid?.newEndpoint.kind === "port" ? nMid.newEndpoint.portId : undefined)).toBe(encodeParametricPortId("n", 0.5));

    const wOnly = patches.find(
      (p) => p.connectorId === asConnectorId("w-only") && p.role === "source",
    );
    expect((wOnly?.newEndpoint.kind === "port" ? wOnly.newEndpoint.portId : undefined)).toBe(encodeParametricPortId("w", 0.5));
  });

  it("spaces multiple edge attachments at widest relative to a fixed corner", () => {
    const connectors = [
      connector("corner", "nw", "south"),
      connector("a", encodeParametricPortId("n", 0.2), "south"),
      connector("b", encodeParametricPortId("n", 0.8), "south"),
    ];
    const selection = { connectorIds: connectors.map((c) => c.id) };
    const level = SIDE_DISTRIBUTE_MIN_LEVEL;
    const patches = computeConnectorSideDistributePatches(selection, connectors, level);
    const [t0, t1] = sideDistributeParameters(2, level);

    expect(
      patches.some(
        (p) => p.connectorId === asConnectorId("corner") && p.role === "source",
      ),
    ).toBe(false);

    const north = patches
      .filter((p) => p.role === "source" && p.connectorId !== asConnectorId("corner"))
      .sort((a, b) => a.connectorId.localeCompare(b.connectorId));
    expect(north.map((p) => p.connectorId)).toEqual([asConnectorId("a"), asConnectorId("b")]);
    expect((north[0]?.newEndpoint.kind === "port" ? north[0].newEndpoint.portId : undefined)).toBe(encodeParametricPortId("n", t0!));
    expect((north[1]?.newEndpoint.kind === "port" ? north[1].newEndpoint.portId : undefined)).toBe(encodeParametricPortId("n", t1!));
    expect(t0).toBe(0);
    expect(t1).toBe(1);
  });
});
describe("outline-edge equal-chord distribute", () => {
  it("redistributes along triangle silhouette edge with p:o ids", () => {
    const w = 100;
    const h = 80;
    const nodeA = createNodeRecord({
      id: NODE_A,
      type: "triangle",
      bounds: { x: 0, y: 0, width: w, height: h },
    });
    const ring = [
      { x: w / 2, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    const connectors = [
      connector("c1", encodeOutlineEdgePortId(2, 0.2), "east"),
      connector("c2", encodeOutlineEdgePortId(2, 0.8), "east"),
    ];
    const selection = { connectorIds: connectors.map((c) => c.id), nodeIds: [NODE_A] };
    const context = {
      nodes: [nodeA],
      getOutlineRing: () => ring,
    };
    const level = SIDE_DISTRIBUTE_EVEN_LEVEL;
    const patches = computeConnectorSideDistributePatches(
      selection,
      connectors,
      level,
      context,
    );
    const [t0, t1] = sideDistributeParameters(2, level);
    expect(patches).toHaveLength(2);
    const ids = patches
      .map((p) => (p.newEndpoint.kind === "port" ? p.newEndpoint.portId : undefined))
      .sort();
    expect(ids).toEqual(
      [encodeOutlineEdgePortId(2, t0!), encodeOutlineEdgePortId(2, t1!)].sort(),
    );
  });
});
