// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";

import { DiagramEngine } from "@drwr/core";
import {
  DiagramHost,
  EngineProvider,
  useRenderBackendKind,
  useSelection,
  useViewport,
} from "./index";

function mockCanvasContext(): void {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
    setTransform: vi.fn(),
    clearRect: vi.fn(),
    beginPath: vi.fn(),
    stroke: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
  })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

function Probe() {
  const viewport = useViewport();
  const selection = useSelection();
  const backend = useRenderBackendKind();
  return (
    <div>
      <span data-testid="zoom">{viewport.zoom}</span>
      <span data-testid="selection-count">{selection.nodeIds.length}</span>
      <span data-testid="backend">{backend}</span>
    </div>
  );
}

describe("DiagramHost", () => {
  beforeEach(() => {
    mockCanvasContext();
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts an svg surface by default", () => {
    const engine = new DiagramEngine();
    render(
      <EngineProvider engine={engine}>
        <DiagramHost />
      </EngineProvider>,
    );
    const host = screen.getByTestId("diagram-host");
    expect(host.querySelector("svg")).not.toBeNull();
  });

  it("mounts a canvas when the backend is canvas2d", () => {
    const engine = new DiagramEngine({ initialRenderBackendKind: "canvas2d" });
    render(
      <EngineProvider engine={engine}>
        <DiagramHost />
      </EngineProvider>,
    );
    const host = screen.getByTestId("diagram-host");
    expect(host.querySelector("canvas")).not.toBeNull();
  });
});

describe("hooks", () => {
  beforeEach(() => {
    mockCanvasContext();
  });

  afterEach(() => {
    cleanup();
  });

  it("update after simulated bus events", () => {
    const engine = new DiagramEngine();
    render(
      <EngineProvider engine={engine}>
        <Probe />
        <DiagramHost />
      </EngineProvider>,
    );

    expect(screen.getByTestId("zoom").textContent).toBe("1");
    expect(screen.getByTestId("backend").textContent).toBe("svg");

    act(() => {
      engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 2 });
    });
    expect(screen.getByTestId("zoom").textContent).toBe("2");

    act(() => {
      engine.setRenderBackendKind("canvas2d");
    });
    expect(screen.getByTestId("backend").textContent).toBe("canvas2d");

    act(() => {
      engine.setSelection({ nodeIds: [], connectorIds: [], groupIds: [] });
    });
    expect(screen.getByTestId("selection-count").textContent).toBe("0");
  });
});
