import { describe, expect, it, vi } from "vitest";

import { computeEffectiveGridUnit } from "../geometry";
import { GridRenderer } from "./GridRenderer";
import type { RenderBackend } from "../render";
import type { GridRenderContext } from "../render/types";

function mockBackend(): RenderBackend & { lastGrid: GridRenderContext | null } {
  const backend = {
    kind: "svg" as const,
    lastGrid: null as GridRenderContext | null,
    mount: vi.fn(),
    unmount: vi.fn(),
    setViewportTransform: vi.fn(),
    resize: vi.fn(),
    renderGrid(ctx: GridRenderContext) {
      backend.lastGrid = ctx;
    },
    renderScene: vi.fn(),
  };
  return backend;
}

describe("GridRenderer", () => {
  it("passes zoom-adaptive display unit and base unit to the backend", () => {
    const backend = mockBackend();
    const renderer = new GridRenderer();
    const grid = { gridUnitPx: 16, snapEnabled: true };
    const transform = { panX: 0, panY: 0, zoom: 0.1 };

    renderer.render(backend, grid, 800, 600, transform);

    expect(backend.lastGrid).not.toBeNull();
    expect(backend.lastGrid!.baseGridUnitPx).toBe(16);
    expect(backend.lastGrid!.displayGridUnitPx).toBe(
      computeEffectiveGridUnit(16, 0.1),
    );
    expect(backend.lastGrid!.displayGridUnitPx).toBe(128);
  });
});
