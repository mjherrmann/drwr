// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine } from "../engine/DiagramEngine";
import { DiagramSurfaceController } from "./DiagramSurfaceController";
import { resetWheelEventClassifier } from "./wheelDelta";

function mountController(): {
  engine: DiagramEngine;
  controller: DiagramSurfaceController;
  container: HTMLElement;
} {
  const engine = new DiagramEngine();
  const controller = new DiagramSurfaceController(engine);
  const container = document.createElement("div");
  Object.defineProperty(container, "clientWidth", { value: 800, configurable: true });
  Object.defineProperty(container, "clientHeight", { value: 600, configurable: true });
  container.getBoundingClientRect = () =>
    ({
      left: 0,
      top: 0,
      right: 800,
      bottom: 600,
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    }) as DOMRect;
  document.body.appendChild(container);
  controller.mount(container);
  return { engine, controller, container };
}

function dispatchWheel(
  container: HTMLElement,
  init: WheelEventInit,
): WheelEvent {
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    clientX: 100,
    clientY: 100,
    ...init,
  });
  container.dispatchEvent(event);
  return event;
}

describe("DiagramSurfaceController wheel routing (Property 2)", () => {
  afterEach(() => {
    resetWheelEventClassifier();
    document.body.innerHTML = "";
  });

  it("smooth trackpad pixel wheel pans only (does not change zoom)", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 20,
      deltaY: 12,
      deltaMode: 0,
    });

    expect(event.defaultPrevented).toBe(true);
    const viewport = engine.documentStore.getDocument().viewport;
    expect(viewport.zoom).toBe(1);
    expect(viewport.panX).toBe(-20);
    expect(viewport.panY).toBe(-12);
  });

  it("vertical-only trackpad pixel stream pans (density / variance)", () => {
    const { engine, container } = mountController();

    // Horizontal component locks trackpad sticky so the following vertical
    // stream pans (avoids a one-tick zoom before density is known).
    dispatchWheel(container, { deltaX: 4, deltaY: 8, deltaMode: 0 });
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const deltas = [8, 14, 6, 11];
    let lastEvent: WheelEvent | null = null;
    for (const deltaY of deltas) {
      lastEvent = dispatchWheel(container, {
        deltaX: 0,
        deltaY,
        deltaMode: 0,
      });
    }

    expect(lastEvent?.defaultPrevented).toBe(true);
    const viewport = engine.documentStore.getDocument().viewport;
    expect(viewport.zoom).toBe(1);
    expect(viewport.panY).not.toBe(0);
  });

  it("discrete mouse wheel notches zoom at cursor", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(engine.documentStore.getDocument().viewport.zoom).toBeGreaterThan(1);
  });

  it("small sparse mouse wheel notches zoom at cursor", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 0,
      deltaY: -4.000244140625,
      deltaMode: 0,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(engine.documentStore.getDocument().viewport.zoom).toBeGreaterThan(1);
  });

  it("line-mode mouse wheel zooms at cursor", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 0,
      deltaY: -1,
      deltaMode: 1,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(engine.documentStore.getDocument().viewport.zoom).toBeGreaterThan(1);
  });

  it("ctrlKey wheel zooms at cursor without pan-from-delta", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      ctrlKey: true,
    });

    expect(event.defaultPrevented).toBe(true);
    const viewport = engine.documentStore.getDocument().viewport;
    expect(viewport.zoom).toBeGreaterThan(1);
  });

  it("metaKey wheel zooms at cursor", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const event = dispatchWheel(container, {
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
      metaKey: true,
    });

    expect(event.defaultPrevented).toBe(true);
    expect(engine.documentStore.getDocument().viewport.zoom).toBeGreaterThan(1);
  });

  it("calls preventDefault and stopPropagation on handled wheel events", () => {
    const { container } = mountController();
    const preventDefault = vi.fn();
    const stopPropagation = vi.fn();
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaY: 10,
      deltaMode: 0,
    });
    Object.defineProperty(event, "preventDefault", { value: preventDefault });
    Object.defineProperty(event, "stopPropagation", { value: stopPropagation });
    container.dispatchEvent(event);
    expect(preventDefault).toHaveBeenCalled();
    expect(stopPropagation).toHaveBeenCalled();
  });

  it("does not zoom when wheel targets a data-consume-wheel control", () => {
    const { engine, container } = mountController();
    engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1 });

    const control = document.createElement("button");
    control.setAttribute("data-consume-wheel", "");
    container.appendChild(control);

    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaX: 0,
      deltaY: -100,
      deltaMode: 0,
    });
    control.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(1);
  });
});
