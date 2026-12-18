// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine, asNodeId, createNodeRecord } from "@drwr/core";
import { connectorsPlugin } from "@drwr/plugin-connectors";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { EngineProvider } from "@drwr/react";

import { EditorLayout } from "./EditorLayout";
import { OpenDocumentSetProvider } from "./bootstrap/OpenDocumentSetProvider";
import { ToastProvider } from "./toast/ToastProvider";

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

function makeEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  return engine;
}

function renderLayout(engine: DiagramEngine) {
  return render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <OpenDocumentSetProvider initialIds={[engine.documentStore.getDocument().id]}>
          <EditorLayout />
        </OpenDocumentSetProvider>
      </EngineProvider>
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockCanvasContext();
});

afterEach(() => {
  cleanup();
});

describe("EditorLayout", () => {
  it("renders the top bar, shape toolbar, host, and floating defaults panels", () => {
    const engine = makeEngine();
    renderLayout(engine);

    expect(screen.getByRole("group", { name: "Undo and redo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Square" })).toBeInTheDocument();
    expect(screen.getByTestId("diagram-drop-host")).toBeInTheDocument();
    expect(screen.getByLabelText("Default fill colour")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
    expect(screen.getByTestId("floating-properties-dock")).toBeInTheDocument();
  });

  it("switches the render backend via the toggle", () => {
    const engine = makeEngine();
    const host = renderLayout(engine).container;

    expect(host.querySelector("svg")).not.toBeNull();
    expect(host.querySelector("canvas")).toBeNull();

    const toggle = screen.getByLabelText("Render backend");
    fireEvent.change(toggle, { target: { value: "canvas2d" } });

    expect(host.querySelector("canvas")).not.toBeNull();
  });

  it("shows the node properties form for a single node selection", () => {
    const engine = makeEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    renderLayout(engine);

    act(() => {
      engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    });

    expect(screen.getByLabelText("Fill", { exact: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Rotate CW" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Document defaults" })).toBeInTheDocument();
  });

  it("does not expose rotation controls in the properties panel", () => {
    const engine = makeEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    renderLayout(engine);
    act(() => {
      engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    });

    expect(screen.queryByLabelText("Angle (°)")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bring forward" })).not.toBeInTheDocument();
  });

  it("registers both plugins so shapes and the connector type are available", () => {
    const engine = makeEngine();
    expect(engine.pluginHost.nodeRegistry.getPaletteItems().length).toBeGreaterThanOrEqual(5);
    expect(engine.pluginHost.connectorRegistry.get("default")).toBeDefined();
  });

  it("toggles shape/properties drawer open classes without clearing selection", () => {
    const engine = makeEngine();
    engine.documentStore.addNode(
      createNodeRecord({
        id: asNodeId("n1"),
        type: "square",
        bounds: { x: 0, y: 0, width: 80, height: 80 },
      }),
    );
    const { container } = renderLayout(engine);
    act(() => {
      engine.setSelection({ nodeIds: [asNodeId("n1")], connectorIds: [], groupIds: [] });
    });

    const layout = container.querySelector(".editor-layout");
    expect(layout).not.toBeNull();
    expect(layout!.className).not.toContain("editor-layout--shapes-open");
    expect(layout!.className).not.toContain("editor-layout--properties-open");

    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    expect(layout!.className).toContain("editor-layout--shapes-open");
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);

    fireEvent.click(screen.getByRole("button", { name: "Properties" }));
    expect(layout!.className).toContain("editor-layout--properties-open");
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);

    // Side tabs toggle closed — canvas remains; no overlay backdrop.
    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    fireEvent.click(screen.getByRole("button", { name: "Properties" }));
    expect(layout!.className).not.toContain("editor-layout--shapes-open");
    expect(layout!.className).not.toContain("editor-layout--properties-open");
    expect(engine.getSelection().nodeIds).toEqual([asNodeId("n1")]);
  });

  it("closes drawers when a palette HTML5 drag ends (tablet drop path)", () => {
    const engine = makeEngine();
    const { container } = renderLayout(engine);
    const layout = container.querySelector(".editor-layout")!;

    fireEvent.click(screen.getByRole("button", { name: "Shapes" }));
    expect(layout.className).toContain("editor-layout--shapes-open");

    const dataTransfer = {
      setData: vi.fn(),
      setDragImage: vi.fn(),
      effectAllowed: "none",
    };
    const squareBtn = screen.getByRole("button", { name: "Square" });
    fireEvent.dragStart(squareBtn, { dataTransfer });
    expect(layout.className).toContain("editor-layout--shapes-open");

    fireEvent.dragEnd(squareBtn);
    expect(layout.className).not.toContain("editor-layout--shapes-open");
  });

  it("exposes phone light-edit Fit control that updates the viewport", () => {
    const engine = makeEngine();
    const host = document.createElement("div");
    host.setAttribute("data-testid", "diagram-host");
    Object.defineProperty(host, "clientWidth", { value: 400, configurable: true });
    Object.defineProperty(host, "clientHeight", { value: 400, configurable: true });
    document.body.appendChild(host);

    act(() => {
      engine.documentStore.addNode(
        createNodeRecord({
          id: asNodeId("n-fit"),
          type: "square",
          bounds: { x: 0, y: 0, width: 200, height: 100 },
        }),
      );
    });
    renderLayout(engine);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));

    const viewport = engine.documentStore.getDocument().viewport;
    expect(viewport.zoom).toBeGreaterThan(0);
    expect(Number.isFinite(viewport.panX)).toBe(true);
    host.remove();
  });
});
