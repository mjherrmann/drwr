import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { MAJOR_GRID_INTERVAL } from "../config";
import { enumerateGridSegments } from "./gridDraw";
import type { GridRenderContext } from "./types";

const bounds = { x: 0, y: 0, width: 192, height: 192 };

function ctx(displayGridUnitPx: number, baseGridUnitPx: number): GridRenderContext {
  return { displayGridUnitPx, baseGridUnitPx, visibleWorldBounds: bounds };
}

describe("enumerateGridSegments", () => {
  it("matches legacy output when display equals base", () => {
    const base = 16;
    const segments = enumerateGridSegments(ctx(base, base));
    const majorXs = segments
      .filter((s) => s.major && s.x1 === s.x2)
      .map((s) => s.x1)
      .sort((a, b) => a - b);

    expect(majorXs).toEqual([0, 96, 192]);
    expect(segments.filter((s) => !s.major).length).toBeGreaterThan(0);
  });

  it("keeps a visual 6×6 major pattern when display is coarser than base", () => {
    const base = 16;
    const display = 32;
    const segments = enumerateGridSegments(ctx(display, base));
    const majorIntervalWorld = MAJOR_GRID_INTERVAL * display;

    const majorXs = segments
      .filter((s) => s.major && s.x1 === s.x2)
      .map((s) => s.x1)
      .sort((a, b) => a - b);

    // Every 6 visible cells (192), not every 3 (96) as base-anchored classification did.
    expect(majorXs).toEqual([0, 192]);
    for (const x of majorXs) {
      expect(Math.abs(x % majorIntervalWorld)).toBeLessThan(1e-9);
    }
    expect(majorXs).not.toContain(96);
  });

  it("does not mark adjacent fine lines as major when display is finer than base", () => {
    const base = 16;
    const display = 4;
    const segments = enumerateGridSegments(ctx(display, base));
    const majorXs = segments
      .filter((s) => s.major && s.x1 === s.x2)
      .map((s) => s.x1)
      .sort((a, b) => a - b);

    // Majors every 6 display steps (24 world), never neighboring display lines.
    expect(majorXs).toEqual([0, 24, 48, 72, 96, 120, 144, 168, 192]);
    for (let i = 1; i < majorXs.length; i += 1) {
      expect(majorXs[i]! - majorXs[i - 1]!).toBe(MAJOR_GRID_INTERVAL * display);
    }
  });
});

describe("Property 4: Major lines every MAJOR_GRID_INTERVAL display steps", () => {
  it("marks major segments only on display-major world coordinates", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 4, max: 64 }),
        fc.integer({ min: -3, max: 3 }),
        (base, power) => {
          const display = base * 2 ** power;
          if (display <= 0) return;
          const segments = enumerateGridSegments(ctx(display, base));
          const majorIntervalWorld = MAJOR_GRID_INTERVAL * display;

          for (const segment of segments) {
            const coord = segment.x1 === segment.x2 ? segment.x1 : segment.y1;
            const displayIndex = Math.round(coord / display);
            const onDisplayMajor = displayIndex % MAJOR_GRID_INTERVAL === 0;
            expect(segment.major).toBe(onDisplayMajor);
            if (segment.major) {
              expect(Math.abs(coord % majorIntervalWorld)).toBeLessThan(1e-9);
            }
          }
        },
      ),
      { numRuns: 50 },
    );
  });
});
