import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord, type Point } from "../types";
import {
  adaptivePerimeterPorts,
  ellipseEqualChordRing,
  encodeParametricPortId,
  PORT_COINCIDENCE_EPSILON,
  portOfferSpacing,
} from "./index";

function makeNode(width: number, height: number, type = "rect"): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`node-${width}x${height}`),
    type,
    bounds: { x: 0, y: 0, width, height },
  });
}

const CARDINALS = new Set(["north", "east", "south", "west"]);
const CORNERS = new Set(["nw", "ne", "se", "sw"]);

describe("adaptivePerimeterPorts", () => {
  it("always includes corners and cardinals when at least one edge is long", () => {
    const node = makeNode(160, 160);
    const ports = adaptivePerimeterPorts(node, 16);
    for (const id of [...CORNERS, ...CARDINALS]) {
      expect(ports.some((p) => p.id === id)).toBe(true);
    }
  });

  it("offers cardinals only when every outline edge is short vs Effective_Grid_Unit", () => {
    // 96×96 at unit 64 (≈20% zoom with base 16): all edges < 2×unit
    const node = makeNode(96, 96);
    const ports = adaptivePerimeterPorts(node, 64);
    expect(ports.map((p) => p.id).sort()).toEqual(["east", "north", "south", "west"]);
    expect(ports.some((p) => CORNERS.has(p.id))).toBe(false);
    expect(ports.some((p) => p.id.startsWith("p:"))).toBe(false);
  });

  it("densifies long AABB edges with equal chord spacing", () => {
    const node = makeNode(160, 48);
    const ports = adaptivePerimeterPorts(node, 16);
    expect(ports.some((p) => p.id === "north")).toBe(true);
    expect(ports.some((p) => p.id === "east")).toBe(true);
    // Long north edge should gain parametric interiors.
    expect(ports.some((p) => p.id.startsWith("p:n:"))).toBe(true);
    // Never emit parametric exactly at midpoint — named cardinal wins.
    expect(ports.some((p) => p.id === encodeParametricPortId("n", 0.5))).toBe(false);
  });

  it("keeps uniform spacing around mid when round(len/spacing) is odd", () => {
    // Offer spacing is 2×EGU. 176 / 32 = 5.5 → rounds to 6 (even) or 5/6 path;
    // 160 / 32 = 5 (odd) before evenSteps — ensure no half-spacing clustering.
    const node = makeNode(160, 160);
    const unit = 16;
    const spacing = unit * 2;
    const ports = adaptivePerimeterPorts(node, unit);
    const northXs = ports
      .filter((p) => Math.abs(p.local.y) < 1e-9)
      .map((p) => p.local.x)
      .sort((a, b) => a - b);
    expect(northXs.length).toBeGreaterThan(2);
    const gaps: number[] = [];
    for (let i = 1; i < northXs.length; i++) {
      gaps.push(northXs[i]! - northXs[i - 1]!);
    }
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    expect(Math.abs(mean - spacing)).toBeLessThan(spacing * 0.35);
    for (const g of gaps) {
      expect(Math.abs(g - mean)).toBeLessThan(spacing * 0.35);
      expect(g).toBeGreaterThan(spacing * 0.75);
    }
  });

  it("spreads ports along tall thin long edges instead of clustering at mid", () => {
    const node = makeNode(48, 220);
    const ports = adaptivePerimeterPorts(node, 8);
    const westT = ports
      .filter((p) => p.id.startsWith("p:w:"))
      .map((p) => Number(p.id.split(":")[2]));
    expect(westT.some((t) => t < 0.25)).toBe(true);
    expect(westT.some((t) => t > 0.75)).toBe(true);
    expect(westT.length).toBeGreaterThan(8);
  });

  it("applies Short_Edge independently per outline edge", () => {
    // Wide short rectangle: north long enough to densify at unit=16 (w > 6×16),
    // east shorter than a major cell (h=48 ≤ 96) so no parametric east/west.
    const node = makeNode(160, 48);
    const ports = adaptivePerimeterPorts(node, 16);
    expect(ports.some((p) => p.id.startsWith("p:e:"))).toBe(false);
    expect(ports.some((p) => p.id.startsWith("p:w:"))).toBe(false);
    expect(ports.some((p) => p.id.startsWith("p:n:"))).toBe(true);
    expect(ports.some((p) => p.id === "east")).toBe(true);
    expect(ports.some((p) => p.id === "north")).toBe(true);
  });

  it("skips interiors on edges no longer than one major cell at Effective_Grid_Unit", () => {
    // Default 1× major square at unit=16: corners + cardinals only.
    const node = makeNode(96, 96);
    const ports = adaptivePerimeterPorts(node, 16);
    expect(ports.every((p) => CORNERS.has(p.id) || CARDINALS.has(p.id))).toBe(true);
    expect(ports.some((p) => p.id.startsWith("p:"))).toBe(false);
  });

  it("has unique ids and unique local positions", () => {
    const node = makeNode(160, 48);
    const ports = adaptivePerimeterPorts(node, 16);
    const ids = ports.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    const keys = ports.map((p) => `${p.local.x.toFixed(9)},${p.local.y.toFixed(9)}`);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("non-positive unit yields corners + cardinals only", () => {
    const node = makeNode(160, 48);
    for (const unit of [0, -8]) {
      const ports = adaptivePerimeterPorts(node, unit);
      expect(ports).toHaveLength(8);
      expect(ports.every((p) => CORNERS.has(p.id) || CARDINALS.has(p.id))).toBe(true);
      expect(ports.some((p) => p.id.startsWith("p:"))).toBe(false);
    }
  });

  it("stable emission includes north before east before south before west named anchors", () => {
    const node = makeNode(160, 48);
    const ports = adaptivePerimeterPorts(node, 16);
    const firstNorth = ports.findIndex((p) => p.id === "north");
    const firstEast = ports.findIndex((p) => p.id === "east");
    const firstSouth = ports.findIndex((p) => p.id === "south");
    const firstWest = ports.findIndex((p) => p.id === "west");
    expect(firstNorth).toBeGreaterThanOrEqual(0);
    expect(firstNorth).toBeLessThan(firstEast);
    expect(firstEast).toBeLessThan(firstSouth);
    expect(firstSouth).toBeLessThan(firstWest);
  });

  it("polygon offers edge midpoints (not N/E/S/W) on the circumcircle manifold", () => {
    const w = 100;
    const h = 100;
    const node = makeNode(w, h, "diamond");
    const ring = [
      { x: w / 2, y: 0 },
      { x: w, y: h / 2 },
      { x: w / 2, y: h },
      { x: 0, y: h / 2 },
    ];
    const ports = adaptivePerimeterPorts(node, 64, { outlineRing: ring });
    expect(ports).toHaveLength(4);
    for (const id of CARDINALS) {
      expect(ports.some((p) => p.id === id)).toBe(false);
    }
    for (let i = 0; i < 4; i++) {
      expect(ports.some((p) => p.id === `p:o${i}:0.5`)).toBe(true);
    }
    // Markers sit on circumcircle; attachment is along the ray through the geometric mid.
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.hypot(w / 2, h / 2);
    for (const p of ports) {
      expect(Math.abs(Math.hypot(p.local.x - cx, p.local.y - cy) - R)).toBeLessThan(1e-6);
    }
  });

  it("equilateral triangle half-edges mirror about each edge midpoint", () => {
    const w = 100;
    const h = 100 * (Math.sqrt(3) / 2);
    const node = makeNode(w, h, "triangle");
    const ring = [
      { x: w / 2, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    const ports = adaptivePerimeterPorts(node, 16, { outlineRing: ring });
    const byEdge = new Map<number, number[]>();
    for (const p of ports) {
      const m = /^p:o(\d+):(.+)$/.exec(p.id);
      if (!m) continue;
      const e = Number(m[1]);
      const list = byEdge.get(e) ?? [];
      list.push(Number(m[2]));
      byEdge.set(e, list);
    }
    expect(byEdge.size).toBe(3);
    for (const [, ts] of byEdge) {
      const interiors = ts.filter((t) => t > 1e-9 && t < 1 - 1e-9).sort((a, b) => a - b);
      for (const t of interiors) {
        if (Math.abs(t - 0.5) < 1e-9) continue;
        expect(interiors.some((u) => Math.abs(u - (1 - t)) < 1e-6)).toBe(true);
      }
      const below = interiors.filter((t) => t < 0.5 - 1e-9).length;
      const above = interiors.filter((t) => t > 0.5 + 1e-9).length;
      expect(above).toBe(below);
    }
    // Left and right slants (edges 0 and 2) expose the same interior count.
    const e0 = (byEdge.get(0) ?? []).filter((t) => t > 1e-9 && t < 1 - 1e-9);
    const e2 = (byEdge.get(2) ?? []).filter((t) => t > 1e-9 && t < 1 - 1e-9);
    expect(e0.length).toBe(e2.length);
  });

  it("outline ring densifies triangle slants on the circumcircle manifold", () => {
    const w = 100;
    const h = 80;
    const node = makeNode(w, h);
    const ring = [
      { x: w / 2, y: 0 },
      { x: w, y: h },
      { x: 0, y: h },
    ];
    const coarse = adaptivePerimeterPorts(node, 64, { outlineRing: ring });
    const fine = adaptivePerimeterPorts(node, 8, { outlineRing: ring });
    expect(fine.length).toBeGreaterThan(coarse.length);
    // Polygon mode: edge midpoints (no named cardinals / AABB corners).
    for (const id of CARDINALS) {
      expect(fine.some((p) => p.id === id)).toBe(false);
    }
    expect(fine.some((p) => CORNERS.has(p.id))).toBe(false);
    expect(fine.some((p) => p.id === "p:o0:0.5")).toBe(true);
    expect(fine.some((p) => p.id === "p:o1:0.5")).toBe(true);
    expect(fine.some((p) => p.id === "p:o2:0.5")).toBe(true);
    expect(fine.some((p) => p.id.startsWith("p:o"))).toBe(true);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.hypot(w / 2, h / 2);
    for (const p of fine.filter((x) => x.id.startsWith("p:o"))) {
      const r = Math.hypot(p.local.x - cx, p.local.y - cy);
      expect(Math.abs(r - R)).toBeLessThan(1e-6);
    }
  });

  it("offers a port on the same ray as every flat-top hexagon and octagon vertex", () => {
    const w = 100;
    const h = 100;
    const node = makeNode(w, h);
    const cx = w / 2;
    const cy = h / 2;
    const center = { x: cx, y: cy };

    function regularRing(sides: number, startAngle: number) {
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i < sides; i++) {
        const a = startAngle + (i * 2 * Math.PI) / sides;
        pts.push({ x: cx + (w / 2) * Math.cos(a), y: cy + (h / 2) * Math.sin(a) });
      }
      return pts;
    }

    function sameOutwardRay(
      a: { x: number; y: number },
      b: { x: number; y: number },
    ): boolean {
      const ax = a.x - center.x;
      const ay = a.y - center.y;
      const bx = b.x - center.x;
      const by = b.y - center.y;
      const cross = ax * by - ay * bx;
      const dot = ax * bx + ay * by;
      return Math.abs(cross) < 1e-6 * Math.max(w, h) && dot > 0;
    }

    for (const { sides, start } of [
      { sides: 6, start: -Math.PI / 2 + Math.PI / 6 },
      { sides: 8, start: -Math.PI / 2 + Math.PI / 8 },
    ]) {
      const ring = regularRing(sides, start);
      const ports = adaptivePerimeterPorts(node, 16, { outlineRing: ring });
      for (const vertex of ring) {
        const hit = ports.some(
          (p) =>
            Math.hypot(p.local.x - vertex.x, p.local.y - vertex.y) < 1e-6 ||
            sameOutwardRay(p.local, vertex),
        );
        expect(hit).toBe(true);
      }
    }
  });

  it("exports PORT_COINCIDENCE_EPSILON", () => {
    expect(PORT_COINCIDENCE_EPSILON).toBe(1e-6);
  });

  it("circle sample-set offer is angularly uniform (no forced-corner clustering)", () => {
    const w = 160;
    const h = 160;
    const unit = 8;
    const node = makeNode(w, h, "circle");
    const ring = ellipseEqualChordRing(w, h, portOfferSpacing(unit));
    const ports = adaptivePerimeterPorts(node, unit, {
      outlineRing: ring,
      ringIsSampleSet: true,
    });

    expect(ports.length).toBe(ring.length);
    expect(ports.filter((p) => CARDINALS.has(p.id))).toHaveLength(4);
    // Corners only when a sample lands on a diagonal — not forced into every offer.
    expect(ports.some((p) => CORNERS.has(p.id))).toBe(ring.length % 8 === 0);

    const cx = w / 2;
    const cy = h / 2;
    const angles = ports
      .map((p: { local: Point }) => Math.atan2(p.local.y - cy, p.local.x - cx))
      .sort((a, b) => a - b);
    const expectedGap = (2 * Math.PI) / angles.length;
    for (let i = 0; i < angles.length; i++) {
      const a = angles[i]!;
      const b = angles[(i + 1) % angles.length]! + (i === angles.length - 1 ? 2 * Math.PI : 0);
      expect(Math.abs(b - a - expectedGap)).toBeLessThan(1e-9);
    }
  });

  it("sample-set does not seed AABB corners when the ring has none on diagonals", () => {
    const w = 160;
    const h = 160;
    const unit = 8;
    const node = makeNode(w, h, "circle");
    // 20 samples → every 18°; diagonals at 45° are between samples.
    const ring = ellipseEqualChordRing(w, h, (Math.PI * w) / 20);
    expect(ring.length).toBe(20);
    const ports = adaptivePerimeterPorts(node, unit, {
      outlineRing: ring,
      ringIsSampleSet: true,
    });
    expect(ports.some((p) => CORNERS.has(p.id))).toBe(false);
    expect(ports).toHaveLength(20);
  });
});
