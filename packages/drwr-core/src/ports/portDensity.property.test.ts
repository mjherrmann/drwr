import { describe, expect, it } from "vitest";

import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord, type Point } from "../types";
import {
  adaptivePerimeterPorts,
  ellipseEqualChordRing,
  portOfferSpacing,
} from "./index";

function makeNode(width: number, height: number, type = "rect"): NodeRecord {
  return createNodeRecord({
    id: asNodeId(`n-${width}x${height}`),
    type,
    bounds: { x: 0, y: 0, width, height },
  });
}

function chordSpacings(ring: readonly Point[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    out.push(Math.hypot(b.x - a.x, b.y - a.y));
  }
  return out;
}

/** Marker x samples along the north AABB edge. */
function northEdgeXs(ports: readonly { local: Point }[]): number[] {
  return ports
    .filter((p) => Math.abs(p.local.y) < 1e-9)
    .map((p) => p.local.x)
    .sort((a, b) => a - b);
}

describe("port density requirements (all shapes)", () => {
  it("zoom out (coarser Effective_Grid_Unit) reduces offer count on AABB and polygon rings", () => {
    const node = makeNode(160, 96);
    const aabbFine = adaptivePerimeterPorts(node, 8);
    const aabbCoarse = adaptivePerimeterPorts(node, 32);
    expect(aabbCoarse.length).toBeLessThan(aabbFine.length);

    const diamond = [
      { x: 80, y: 0 },
      { x: 160, y: 48 },
      { x: 80, y: 96 },
      { x: 0, y: 48 },
    ];
    const polyFine = adaptivePerimeterPorts(node, 8, { outlineRing: diamond });
    const polyCoarse = adaptivePerimeterPorts(node, 32, { outlineRing: diamond });
    expect(polyCoarse.length).toBeLessThan(polyFine.length);
  });

  it("larger perimeter (bigger center→edge distance) yields more ports at fixed unit", () => {
    const unit = 16;
    // Both above the 2×unit “cardinals only” floor so density can grow with size.
    const small = adaptivePerimeterPorts(makeNode(80, 80), unit);
    const large = adaptivePerimeterPorts(makeNode(240, 240), unit);
    expect(large.length).toBeGreaterThan(small.length);

    const spacing = portOfferSpacing(unit);
    const smallCircle = ellipseEqualChordRing(80, 80, spacing);
    const largeCircle = ellipseEqualChordRing(240, 240, spacing);
    expect(largeCircle.length).toBeGreaterThan(smallCircle.length);

    const smallOffer = adaptivePerimeterPorts(makeNode(80, 80, "circle"), unit, {
      outlineRing: smallCircle,
      ringIsSampleSet: true,
    });
    const largeOffer = adaptivePerimeterPorts(makeNode(240, 240, "circle"), unit, {
      outlineRing: largeCircle,
      ringIsSampleSet: true,
    });
    expect(largeOffer.length).toBeGreaterThan(smallOffer.length);
  });

  it("interior samples are spaced ≈ 2 × Effective_Grid_Unit along each AABB edge", () => {
    const node = makeNode(192, 48);
    const unit = 16;
    const spacing = portOfferSpacing(unit);
    const ports = adaptivePerimeterPorts(node, unit);
    const north = northEdgeXs(ports);
    expect(north.length).toBeGreaterThan(2);
    const gaps: number[] = [];
    for (let i = 1; i < north.length; i++) {
      gaps.push(north[i]! - north[i - 1]!);
    }
    const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
    expect(Math.abs(mean - spacing)).toBeLessThan(spacing * 0.35);
    for (const g of gaps) {
      expect(Math.abs(g - mean)).toBeLessThan(spacing * 0.55);
    }
  });

  it("polygon outline edges get uniform chord samples along each edge", () => {
    const unit = 16;
    const w = 192;
    const h = 96;
    const node = makeNode(w, h);
    const diamond = [
      { x: w / 2, y: 0 },
      { x: w, y: h / 2 },
      { x: w / 2, y: h },
      { x: 0, y: h / 2 },
    ];
    const ports = adaptivePerimeterPorts(node, unit, { outlineRing: diamond });
    // Equal-chord `t` on each outline edge (circumcircle markers / p:o ids).
    const byEdge = new Map<number, number[]>();
    for (const p of ports) {
      const m = /^p:o(\d+):(.+)$/.exec(p.id);
      if (!m) continue;
      const e = Number(m[1]);
      const list = byEdge.get(e) ?? [];
      list.push(Number(m[2]));
      byEdge.set(e, list);
    }
    expect(byEdge.size).toBe(4);
    for (const [, ts] of byEdge) {
      const sorted = [...ts].sort((a, b) => a - b);
      expect(sorted.length).toBeGreaterThanOrEqual(2);
      // Interiors (excluding exact corners if present) mirror about the midpoint.
      const interiors = sorted.filter((t) => t > 1e-9 && t < 1 - 1e-9);
      const below = interiors.filter((t) => t < 0.5 - 1e-9).length;
      const above = interiors.filter((t) => t > 0.5 + 1e-9).length;
      expect(above).toBe(below);
    }
  });

  it("ellipseEqualChordRing chords stay near the target spacing", () => {
    const unit = 16;
    const ring = ellipseEqualChordRing(120, 80, unit);
    const gaps = chordSpacings(ring);
    expect(ring.length).toBeGreaterThanOrEqual(8);
    for (const g of gaps) {
      expect(g).toBeGreaterThan(unit * 0.5);
      expect(g).toBeLessThan(unit * 1.6);
    }
  });

  it("circle sample-set offer coarsens when unit doubles", () => {
    const node = makeNode(100, 100, "circle");
    const fineRing = ellipseEqualChordRing(100, 100, portOfferSpacing(8));
    const coarseRing = ellipseEqualChordRing(100, 100, portOfferSpacing(32));
    const fine = adaptivePerimeterPorts(node, 8, {
      outlineRing: fineRing,
      ringIsSampleSet: true,
    });
    const coarse = adaptivePerimeterPorts(node, 32, {
      outlineRing: coarseRing,
      ringIsSampleSet: true,
    });
    expect(coarse.length).toBeLessThan(fine.length);
  });

  it("scaled-up node keeps world port spacing ≈ portOfferSpacing (resize via scale)", () => {
    const unit = 4;
    const spacing = portOfferSpacing(unit);
    const base = makeNode(96, 96);
    const scaled: NodeRecord = { ...base, scaleX: 7, scaleY: 7 };
    const basePorts = adaptivePerimeterPorts(base, unit);
    const scaledPorts = adaptivePerimeterPorts(scaled, unit);

    const northLocal = (ports: readonly { local: Point }[]) =>
      ports
        .filter((p) => Math.abs(p.local.y) < 1e-9)
        .map((p) => p.local.x)
        .sort((a, b) => a - b);

    const baseXs = northLocal(basePorts);
    const scaledXs = northLocal(scaledPorts);
    expect(scaledXs.length).toBeGreaterThan(baseXs.length * 5);

    // World gap = local gap × scaleX
    const scaledLocalGaps: number[] = [];
    for (let i = 1; i < scaledXs.length; i++) {
      scaledLocalGaps.push(scaledXs[i]! - scaledXs[i - 1]!);
    }
    const meanLocal = scaledLocalGaps.reduce((s, g) => s + g, 0) / scaledLocalGaps.length;
    const meanWorld = meanLocal * 7;
    expect(Math.abs(meanWorld - spacing)).toBeLessThan(spacing * 0.15);
  });
});
