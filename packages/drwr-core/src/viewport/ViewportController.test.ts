import { describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "../engine";
import { ViewportController } from "./ViewportController";

describe("ViewportController", () => {
  it("persists pan and zoom in the document store", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.setPanZoom(40, 50, 2);
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 40,
      panY: 50,
      zoom: 2,
    });
  });

  it("clamps zoom to configured limits", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine, { minZoom: 0.5, maxZoom: 2 });
    controller.setPanZoom(0, 0, 10);
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(2);
    controller.setPanZoom(0, 0, 0.01);
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(0.5);
  });

  it("emits viewport:changed on update", () => {
    const engine = new DiagramEngine();
    const handler = vi.fn();
    engine.eventBus.on("viewport:changed", handler);
    const controller = new ViewportController(engine);
    controller.setPanZoom(1, 2, 1.5);
    expect(handler).toHaveBeenCalledWith({ panX: 1, panY: 2, zoom: 1.5 });
  });

  it("keeps the world point under the cursor fixed when zooming", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.setPanZoom(100, 100, 1);
    controller.zoomAtWheel({ x: 200, y: 200 }, -100);
    const after = engine.documentStore.getDocument().viewport;
    const worldX = (200 - after.panX) / after.zoom;
    const worldY = (200 - after.panY) / after.zoom;
    expect(worldX).toBeCloseTo(100, 5);
    expect(worldY).toBeCloseTo(100, 5);
  });

  it("keeps the world point under the cursor fixed for zoomAtScreenPoint", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.setPanZoom(100, 100, 1);
    controller.zoomAtScreenPoint({ x: 200, y: 200 }, 2);
    const after = engine.documentStore.getDocument().viewport;
    expect(after.zoom).toBe(2);
    const worldX = (200 - after.panX) / after.zoom;
    const worldY = (200 - after.panY) / after.zoom;
    expect(worldX).toBeCloseTo(100, 5);
    expect(worldY).toBeCloseTo(100, 5);
  });

  it("clamps zoomAtScreenPoint to configured min/max", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine, { minZoom: 0.5, maxZoom: 2 });
    controller.setPanZoom(0, 0, 1);
    controller.zoomAtScreenPoint({ x: 100, y: 100 }, 10);
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(2);
    controller.zoomAtScreenPoint({ x: 100, y: 100 }, 0.01);
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(0.5);
  });

  it("pans by screen delta", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.setPanZoom(0, 0, 1);
    controller.panByScreenDelta(15, -10);
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 15,
      panY: -10,
      zoom: 1,
    });
  });

  it("fits a world rect into the host, centered", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.fitWorldRect({ x: 0, y: 0, width: 200, height: 100 }, 400, 400, {
      paddingPx: 0,
    });
    const after = engine.documentStore.getDocument().viewport;
    expect(after.zoom).toBe(2);
    expect(after.panX).toBe(0);
    expect(after.panY).toBe(100);
  });

  it("centers a world point on screen at a given zoom", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.centerWorldPointAtZoom({ x: 200, y: 150 }, 400, 400, 1);
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 0,
      panY: 50,
      zoom: 1,
    });
  });

  it("fitWorldRect is a no-op for empty rects or host sizes", () => {
    const engine = new DiagramEngine();
    const controller = new ViewportController(engine);
    controller.setPanZoom(5, 6, 1);
    controller.fitWorldRect({ x: 0, y: 0, width: 0, height: 10 }, 400, 400);
    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 5,
      panY: 6,
      zoom: 1,
    });
  });
});
