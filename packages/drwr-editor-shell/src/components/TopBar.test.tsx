// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  DiagramEngine,
  asNodeId,
  createEmptyDocument,
  createNodeRecord,
} from "@drwr/core";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { connectorsPlugin } from "@drwr/plugin-connectors";
import { EngineProvider } from "@drwr/react";

import { TopBar } from "./TopBar";
import { ImageInsertProvider } from "./ImageInsertContext";
import { OpenDocumentSetProvider } from "../bootstrap/OpenDocumentSetProvider";
import { ToastProvider } from "../toast/ToastProvider";

afterEach(() => {
  cleanup();
});

function renderTopBar(engine: DiagramEngine) {
  return render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <OpenDocumentSetProvider initialIds={[engine.documentStore.getDocument().id]}>
          <ImageInsertProvider>
            <TopBar />
          </ImageInsertProvider>
        </OpenDocumentSetProvider>
      </EngineProvider>
    </ToastProvider>,
  );
}

function setupEngine(): DiagramEngine {
  const engine = new DiagramEngine();
  engine.registerPlugin(basicShapesPlugin);
  engine.registerPlugin(connectorsPlugin);
  return engine;
}

describe("TopBar — Zoom", () => {
  it("updates when viewport:changed fires", () => {
    const engine = setupEngine();
    renderTopBar(engine);
    expect(screen.getByRole("button", { name: "Zoom" }).textContent).toBe("100%");

    act(() => {
      engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 1.5 });
    });
    expect(screen.getByRole("button", { name: "Zoom" }).textContent).toBe("150%");
  });

  it("resets to 100% when a new empty sheet is activated after zooming", () => {
    const engine = setupEngine();
    act(() => {
      engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 2 });
    });
    renderTopBar(engine);
    expect(screen.getByRole("button", { name: "Zoom" }).textContent).toBe("200%");

    const fresh = createEmptyDocument({ name: "Fresh" });
    act(() => {
      engine.documentStore.replaceDocument(fresh);
      engine.eventBus.emit("document:loaded", { documentId: fresh.id });
      engine.eventBus.emit("viewport:changed", {
        panX: fresh.viewport.panX,
        panY: fresh.viewport.panY,
        zoom: fresh.viewport.zoom,
      });
    });

    expect(engine.documentStore.getDocument().viewport.zoom).toBe(1);
    expect(screen.getByRole("button", { name: "Zoom" }).textContent).toBe("100%");
  });

  it("clicking the zoom control sets viewport zoom to 100% and centers content", () => {
    const engine = setupEngine();
    const host = document.createElement("div");
    host.setAttribute("data-testid", "diagram-host");
    Object.defineProperty(host, "clientWidth", { value: 400, configurable: true });
    Object.defineProperty(host, "clientHeight", { value: 400, configurable: true });
    document.body.appendChild(host);

    act(() => {
      engine.documentStore.addNode(
        createNodeRecord({
          id: asNodeId("n-zoom"),
          type: "square",
          bounds: { x: 100, y: 100, width: 200, height: 100 },
        }),
      );
      engine.documentStore.updateViewport({ panX: 12, panY: 34, zoom: 1.65 });
    });
    renderTopBar(engine);

    const zoomButton = screen.getByRole("button", { name: "Zoom" });
    expect(zoomButton).toHaveAttribute("title", "Scroll to zoom · Click to reset to 100%");
    fireEvent.click(zoomButton);

    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 0,
      panY: 50,
      zoom: 1,
    });
    expect(zoomButton.textContent).toBe("100%");
    expect(zoomButton).toBeDisabled();
    host.remove();
  });

  it("clicking the zoom control keeps pan when the document has no content", () => {
    const engine = setupEngine();
    act(() => {
      engine.documentStore.updateViewport({ panX: 12, panY: 34, zoom: 1.65 });
    });
    renderTopBar(engine);

    fireEvent.click(screen.getByRole("button", { name: "Zoom" }));

    expect(engine.documentStore.getDocument().viewport).toEqual({
      panX: 12,
      panY: 34,
      zoom: 1,
    });
  });

  it("wheel over the zoom control changes zoom even at 100%", () => {
    const engine = setupEngine();
    const host = document.createElement("div");
    host.setAttribute("data-testid", "diagram-host");
    Object.defineProperty(host, "clientWidth", { value: 400, configurable: true });
    Object.defineProperty(host, "clientHeight", { value: 400, configurable: true });
    document.body.appendChild(host);

    renderTopBar(engine);
    const zoomButton = screen.getByRole("button", { name: "Zoom" });
    expect(zoomButton).toBeDisabled();
    expect(engine.documentStore.getDocument().viewport.zoom).toBe(1);

    const wrap = zoomButton.parentElement;
    expect(wrap).not.toBeNull();
    const event = new WheelEvent("wheel", {
      deltaY: -1,
      bubbles: true,
      cancelable: true,
    });
    const prevented = !wrap!.dispatchEvent(event);

    expect(prevented || event.defaultPrevented).toBe(true);
    expect(engine.documentStore.getDocument().viewport.zoom).toBeGreaterThan(1);
    host.remove();
  });
});

describe("TopBar — Snap toggle", () => {
  it("reflects the document snapEnabled setting", () => {
    const engine = setupEngine();
    renderTopBar(engine);

    const checkbox = screen.getByRole("checkbox", { name: "Snap to grid" });
    expect(checkbox).toBeChecked();
  });
});

describe("TopBar — Connector defaults controls", () => {
  it("does not expose a connect toggle or connector defaults in the top bar", () => {
    const engine = setupEngine();
    renderTopBar(engine);
    expect(screen.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Default connector routing" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Default arrow end" })).not.toBeInTheDocument();
  });
});

describe("TopBar — Diagram defaults controls", () => {
  it("does not host Style / Label / Connector defaults in the top bar", () => {
    const engine = setupEngine();
    renderTopBar(engine);

    expect(screen.queryByLabelText("Default fill colour")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Default stroke colour")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Default stroke width")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Document defaults" })).not.toBeInTheDocument();
  });

  it("keeps snap, zoom, render backend, and undo/redo in the top bar", () => {
    const engine = setupEngine();
    renderTopBar(engine);

    expect(screen.getByLabelText("Snap to grid")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zoom" })).toBeInTheDocument();
    expect(screen.getByLabelText("Render backend")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Undo/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Redo/ })).toBeInTheDocument();
  });
});

describe("TopBar — Settings", () => {
  it("exposes a Settings control", () => {
    const engine = setupEngine();
    renderTopBar(engine);
    expect(screen.getByRole("button", { name: "Settings" })).toBeInTheDocument();
  });
});

describe("TopBar — Phone light-edit cluster", () => {
  it("exposes Fit control", () => {
    const engine = setupEngine();
    renderTopBar(engine);
    expect(screen.getByRole("button", { name: "Fit" })).toBeInTheDocument();
  });

  it("shows Delete only when selection is non-empty and deletes on click", () => {
    const engine = setupEngine();
    const nodeId = asNodeId("n-del");
    act(() => {
      engine.documentStore.addNode(
        createNodeRecord({
          id: nodeId,
          type: "square",
          bounds: { x: 0, y: 0, width: 40, height: 40 },
        }),
      );
      engine.setSelection({ nodeIds: [nodeId], connectorIds: [], groupIds: [] });
    });
    renderTopBar(engine);

    const deleteButton = screen.getByRole("button", { name: "Delete" });
    fireEvent.click(deleteButton);
    expect(engine.documentStore.getDocument().nodes.find((n) => n.id === nodeId)).toBeUndefined();
  });

  it("Fit fits document nodes into the diagram host size", () => {
    const engine = setupEngine();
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
    renderTopBar(engine);
    fireEvent.click(screen.getByRole("button", { name: "Fit" }));

    const viewport = engine.documentStore.getDocument().viewport;
    expect(viewport.zoom).toBeGreaterThan(0);
    expect(Number.isFinite(viewport.panX)).toBe(true);
    expect(Number.isFinite(viewport.panY)).toBe(true);
    host.remove();
  });
});
