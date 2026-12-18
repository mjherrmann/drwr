import { afterEach, describe, expect, it } from "vitest";

import {
  normalizeWheelDelta,
  resetWheelEventClassifier,
  wheelEventPrefersZoom,
  WHEEL_LINE_HEIGHT_PX,
  WHEEL_PAGE_HEIGHT_FALLBACK_PX,
  WHEEL_PIXEL_NOTCH_MIN_PX,
  WHEEL_TRACKPAD_MAX_ABS_DELTA_Y,
  WHEEL_CHANNEL_IDLE_MS,
  WHEEL_ZERO_DY_MOUSE_LOCK_COUNT,
} from "./wheelDelta";

afterEach(() => {
  resetWheelEventClassifier();
});

describe("normalizeWheelDelta", () => {
  it("returns pixel-mode deltas unchanged (DOM_DELTA_PIXEL)", () => {
    expect(
      normalizeWheelDelta({ deltaX: 12.5, deltaY: -40, deltaMode: 0 }),
    ).toEqual({ dx: 12.5, dy: -40 });
  });

  it("scales line-mode deltas by ~16px (DOM_DELTA_LINE)", () => {
    expect(
      normalizeWheelDelta({ deltaX: 2, deltaY: -1, deltaMode: 1 }),
    ).toEqual({
      dx: 2 * WHEEL_LINE_HEIGHT_PX,
      dy: -1 * WHEEL_LINE_HEIGHT_PX,
    });
    expect(WHEEL_LINE_HEIGHT_PX).toBe(16);
  });

  it("scales page-mode deltas by container height when provided", () => {
    expect(
      normalizeWheelDelta(
        { deltaX: 0, deltaY: 1, deltaMode: 2 },
        { pageHeightPx: 600 },
      ),
    ).toEqual({ dx: 0, dy: 600 });
  });

  it("scales page-mode deltas by fallback height when container height omitted", () => {
    expect(
      normalizeWheelDelta({ deltaX: -1, deltaY: 0.5, deltaMode: 2 }),
    ).toEqual({
      dx: -1 * WHEEL_PAGE_HEIGHT_FALLBACK_PX,
      dy: 0.5 * WHEEL_PAGE_HEIGHT_FALLBACK_PX,
    });
    expect(WHEEL_PAGE_HEIGHT_FALLBACK_PX).toBe(800);
  });

  it("normalizes both X and Y independently for each mode", () => {
    expect(
      normalizeWheelDelta({ deltaX: 3, deltaY: 4, deltaMode: 0 }),
    ).toEqual({ dx: 3, dy: 4 });
    expect(
      normalizeWheelDelta({ deltaX: -1, deltaY: 2, deltaMode: 1 }),
    ).toEqual({
      dx: -WHEEL_LINE_HEIGHT_PX,
      dy: 2 * WHEEL_LINE_HEIGHT_PX,
    });
  });
});

describe("wheelEventPrefersZoom", () => {
  it("zooms for ctrl/meta (pinch / modified wheel)", () => {
    expect(
      wheelEventPrefersZoom({
        ctrlKey: true,
        metaKey: false,
        deltaMode: 0,
        deltaX: 0,
        deltaY: 10,
      }),
    ).toBe(true);
    expect(
      wheelEventPrefersZoom({
        ctrlKey: false,
        metaKey: true,
        deltaMode: 0,
        deltaX: 0,
        deltaY: 10,
      }),
    ).toBe(true);
  });

  it("zooms for line/page mouse notches", () => {
    expect(
      wheelEventPrefersZoom({
        ctrlKey: false,
        metaKey: false,
        deltaMode: 1,
        deltaX: 0,
        deltaY: -1,
      }),
    ).toBe(true);
    expect(
      wheelEventPrefersZoom({
        ctrlKey: false,
        metaKey: false,
        deltaMode: 2,
        deltaX: 0,
        deltaY: 1,
      }),
    ).toBe(true);
  });

  it("zooms for vertical-only large pixel notches (Chromium mice)", () => {
    expect(
      wheelEventPrefersZoom({
        ctrlKey: false,
        metaKey: false,
        deltaMode: 0,
        deltaX: 0,
        deltaY: WHEEL_PIXEL_NOTCH_MIN_PX,
      }),
    ).toBe(true);
  });

  it("zooms for sparse small vertical-only mouse notches (e.g. deltaY ≈ 4)", () => {
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4.000244140625,
        },
        1_000,
      ),
    ).toBe(true);
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4.000244140625,
        },
        1_000 + 120,
      ),
    ).toBe(true);
  });

  it("pans for sub-threshold |deltaY| (fine trackpad motion)", () => {
    expect(WHEEL_TRACKPAD_MAX_ABS_DELTA_Y).toBe(4);
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 3.9,
        },
        1_500,
      ),
    ).toBe(false);
  });

  it("does not lock trackpad on a single empty deltaY tick", () => {
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 0,
        },
        1_600,
      ),
    ).toBe(false);
    // Still unknown — a real mouse notch can zoom afterward.
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        1_620,
      ),
    ).toBe(true);
  });

  it("locks mouse after a long vertical-only deltaY ≈ 0 streak", () => {
    const base = 1_800;
    for (let i = 0; i < WHEEL_ZERO_DY_MOUSE_LOCK_COUNT; i++) {
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 0,
        },
        base + i,
      );
    }
    // Later notches in the same burst zoom (mouse channel locked).
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base + WHEEL_ZERO_DY_MOUSE_LOCK_COUNT,
      ),
    ).toBe(true);
  });

  it("keeps zooming when empty ticks appear in a mouse burst", () => {
    const base = 2_200;
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base,
      ),
    ).toBe(true);
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 0,
        },
        base + 10,
      ),
    ).toBe(true);
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base + 20,
      ),
    ).toBe(true);
  });

  it("zooms for fast accelerated mouse scroll (varying |deltaY| ≥ 4)", () => {
    const base = 2_000;
    const deltas = [4, 8, 12, 16, 10];
    for (let i = 0; i < deltas.length; i++) {
      expect(
        wheelEventPrefersZoom(
          {
            ctrlKey: false,
            metaKey: false,
            deltaMode: 0,
            deltaX: 0,
            deltaY: deltas[i]!,
          },
          base + i * 16,
        ),
      ).toBe(true);
    }
  });

  it("pans for pixel scroll with horizontal component (trackpad)", () => {
    expect(
      wheelEventPrefersZoom({
        ctrlKey: false,
        metaKey: false,
        deltaMode: 0,
        deltaX: 2,
        deltaY: 12,
      }),
    ).toBe(false);
  });

  it("keeps panning while trackpad channel is locked for the burst", () => {
    const base = 5_000;
    wheelEventPrefersZoom(
      {
        ctrlKey: false,
        metaKey: false,
        deltaMode: 0,
        deltaX: 3,
        deltaY: 10,
      },
      base,
    );
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base + 30,
      ),
    ).toBe(false);
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 20,
        },
        base + 80,
      ),
    ).toBe(false);
  });

  it("keeps zooming while mouse channel is locked for the burst", () => {
    const base = 6_000;
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base,
      ),
    ).toBe(true);
    for (let i = 1; i <= 4; i++) {
      expect(
        wheelEventPrefersZoom(
          {
            ctrlKey: false,
            metaKey: false,
            deltaMode: 0,
            deltaX: 0,
            deltaY: 8 + i,
          },
          base + i * 16,
        ),
      ).toBe(true);
    }
  });

  it("reclassifies after channel idle pause", () => {
    const base = 7_000;
    wheelEventPrefersZoom(
      {
        ctrlKey: false,
        metaKey: false,
        deltaMode: 0,
        deltaX: 3,
        deltaY: 10,
      },
      base,
    );
    expect(
      wheelEventPrefersZoom(
        {
          ctrlKey: false,
          metaKey: false,
          deltaMode: 0,
          deltaX: 0,
          deltaY: 4,
        },
        base + WHEEL_CHANNEL_IDLE_MS + 1,
      ),
    ).toBe(true);
  });
});
