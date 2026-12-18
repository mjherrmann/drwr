import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { screenToWorld, snapPoint, worldToScreen } from "../geometry";
import { DEFAULT_MAX_ZOOM, DEFAULT_MIN_ZOOM } from "../config";
import { DiagramEngine } from "../engine";
import { ViewportController } from "./ViewportController";

const finite = (min: number, max: number) =>
  fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe("Property 4: Viewport transform invertibility", () => {
  it("worldToScreen ∘ screenToWorld ≈ identity within zoom limits", () => {
    fc.assert(
      fc.property(
        finite(-500, 500),
        finite(-500, 500),
        finite(DEFAULT_MIN_ZOOM, DEFAULT_MAX_ZOOM),
        finite(-200, 200),
        finite(-200, 200),
        (sx, sy, zoom, panX, panY) => {
          const transform = { panX, panY, zoom };
          const screen = { x: sx, y: sy };
          const roundTrip = worldToScreen(screenToWorld(screen, transform), transform);
          expect(roundTrip.x).toBeCloseTo(screen.x, 8);
          expect(roundTrip.y).toBeCloseTo(screen.y, 8);
        },
      ),
    );
  });

  it("ViewportController zoom stays within limits", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), (deltaY) => {
        controller.zoomAtWheel({ x: 50, y: 50 }, deltaY);
        const zoom = engine.documentStore.getDocument().viewport.zoom;
        expect(zoom).toBeGreaterThanOrEqual(DEFAULT_MIN_ZOOM);
        expect(zoom).toBeLessThanOrEqual(DEFAULT_MAX_ZOOM);
      }),
    );
  });
});

describe("Property 5: Grid snap consistency", () => {
  it("snapPoint coordinates are integer multiples of grid unit", () => {
    fc.assert(
      fc.property(
        finite(-1000, 1000),
        finite(-1000, 1000),
        finite(1, 64),
        (x, y, gridUnit) => {
          const snapped = snapPoint({ x, y }, gridUnit);
          expect(snapped.x / gridUnit).toBeCloseTo(Math.round(snapped.x / gridUnit), 10);
          expect(snapped.y / gridUnit).toBeCloseTo(Math.round(snapped.y / gridUnit), 10);
        },
      ),
    );
  });
});
