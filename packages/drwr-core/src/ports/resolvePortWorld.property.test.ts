import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { createNodeRecord } from "../store/factories";
import { asNodeId, type NodeRecord, type Point } from "../types";
import {
  adaptivePerimeterPorts,
  encodeParametricPortId,
  resolvePortDefinition,
  resolvePortWorld,
  type ParametricPortEdge,
} from "./index";

const edges = fc.constantFrom<ParametricPortEdge>("n", "e", "s", "w");
const positiveSize = fc.double({ min: 8, max: 240, noNaN: true, noDefaultInfinity: true });
const positiveUnit = fc.double({ min: 4, max: 128, noNaN: true, noDefaultInfinity: true });
const tArb = fc.double({ min: 0, max: 1, noNaN: true, noDefaultInfinity: true });

const LEGACY_PERIMETER_IDS = [
  "north",
  "east",
  "south",
  "west",
  "nw",
  "ne",
  "se",
  "sw",
  "n-q1",
  "n-q2",
  "e-q1",
  "e-q2",
  "s-q1",
  "s-q2",
  "w-q1",
  "w-q2",
] as const;

function projectOntoEllipse(node: NodeRecord, markerLocal: Point): Point {
  const cx = node.bounds.width / 2;
  const cy = node.bounds.height / 2;
  const rx = Math.max(cx, 1e-9);
  const ry = Math.max(cy, 1e-9);
  const dx = markerLocal.x - cx;
  const dy = markerLocal.y - cy;
  if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return markerLocal;
  const scale = 1 / Math.hypot(dx / rx, dy / ry);
  return { x: cx + dx * scale, y: cy + dy * scale };
}

describe("Property 3: Resolve without offer", () => {
  it("resolves parametric and legacy ids even when absent from the adaptive offer", () => {
    fc.assert(
      fc.property(
        positiveSize,
        positiveSize,
        positiveUnit,
        edges,
        tArb,
        fc.constantFrom(...LEGACY_PERIMETER_IDS),
        (width, height, unit, edge, t, legacyId) => {
          const node = createNodeRecord({
            id: asNodeId("resolve-without-offer"),
            type: "rect",
            bounds: { x: 0, y: 0, width, height },
          });
          const offer = adaptivePerimeterPorts(node, unit);
          const parametricId = encodeParametricPortId(edge, t);

          // Legacy quarters are never offered; parametric may or may not be.
          if (legacyId.includes("-q")) {
            expect(offer.some((p) => p.id === legacyId)).toBe(false);
          }

          const parametricResolved = resolvePortWorld(node, parametricId);
          const legacyResolved = resolvePortWorld(node, legacyId);
          expect(Number.isFinite(parametricResolved.position.x)).toBe(true);
          expect(Number.isFinite(parametricResolved.position.y)).toBe(true);
          expect(Number.isFinite(legacyResolved.position.x)).toBe(true);
          expect(Number.isFinite(legacyResolved.position.y)).toBe(true);
        },
      ),
      { numRuns: 80 },
    );
  });

  it("resolves ids that are guaranteed absent from a coarse offer", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, (width, height) => {
        const node = createNodeRecord({
          id: asNodeId("coarse-absent"),
          type: "rect",
          bounds: { x: 3, y: 5, width, height },
        });
        // Coarse unit → sparse/short-edge offer; legacy quarters never appear.
        const unit = Math.max(width, height);
        const offer = adaptivePerimeterPorts(node, unit);
        const quarterId = "e-q1";
        const fineParametric = encodeParametricPortId("n", 0.125);
        expect(offer.some((p) => p.id === quarterId)).toBe(false);
        expect(offer.some((p) => p.id === fineParametric)).toBe(false);

        expect(Number.isFinite(resolvePortWorld(node, quarterId).position.x)).toBe(true);
        expect(Number.isFinite(resolvePortWorld(node, fineParametric).position.x)).toBe(true);
      }),
      { numRuns: 40 },
    );
  });
});

describe("Property 7: Outline projection unchanged", () => {
  it("attachment equals projectPortAttachment(node, marker) when projection is supplied", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, edges, tArb, (width, height, edge, t) => {
        const node = createNodeRecord({
          id: asNodeId("outline-prop"),
          type: "circle",
          bounds: { x: 0, y: 0, width, height },
        });
        const portId = encodeParametricPortId(edge, t);
        const marker = resolvePortDefinition(node, portId).local;
        const expectedAttachment = projectOntoEllipse(node, marker);
        const resolved = resolvePortWorld(node, portId, undefined, {
          projectAttachment: projectOntoEllipse,
        });
        // World position of expected attachment (identity transform at origin).
        expect(resolved.position.x).toBeCloseTo(expectedAttachment.x, 8);
        expect(resolved.position.y).toBeCloseTo(expectedAttachment.y, 8);
      }),
      { numRuns: 100 },
    );
  });

  it("identity projection for rectilinear markers leaves attachment = marker", () => {
    fc.assert(
      fc.property(positiveSize, positiveSize, edges, tArb, (width, height, edge, t) => {
        const node = createNodeRecord({
          id: asNodeId("rect-identity"),
          type: "rect",
          bounds: { x: 5, y: 7, width, height },
        });
        const portId = encodeParametricPortId(edge, t);
        const marker = resolvePortDefinition(node, portId).local;
        const resolved = resolvePortWorld(node, portId, undefined, {
          projectAttachment: (_n, m) => m,
        });
        expect(resolved.position.x).toBeCloseTo(5 + marker.x, 8);
        expect(resolved.position.y).toBeCloseTo(7 + marker.y, 8);
      }),
      { numRuns: 50 },
    );
  });
});
