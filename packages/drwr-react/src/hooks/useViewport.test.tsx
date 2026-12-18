// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { createEmptyDocument, DiagramEngine } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useViewport } from "./useViewport";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { panX, panY, zoom } = useViewport();
  return (
    <div>
      <span data-testid="pan-x">{String(panX)}</span>
      <span data-testid="pan-y">{String(panY)}</span>
      <span data-testid="zoom">{String(zoom)}</span>
    </div>
  );
}

function renderProbe(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <Probe />
    </EngineProvider>,
  );
}

describe("useViewport", () => {
  it("returns the initial document viewport", () => {
    const engine = new DiagramEngine();
    const viewport = engine.documentStore.getDocument().viewport;
    renderProbe(engine);

    expect(screen.getByTestId("pan-x").textContent).toBe(String(viewport.panX));
    expect(screen.getByTestId("pan-y").textContent).toBe(String(viewport.panY));
    expect(screen.getByTestId("zoom").textContent).toBe(String(viewport.zoom));
  });

  it("updates after viewport:changed", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.documentStore.updateViewport({ panX: 12, panY: 34, zoom: 2 });
    });

    expect(screen.getByTestId("pan-x").textContent).toBe("12");
    expect(screen.getByTestId("pan-y").textContent).toBe("34");
    expect(screen.getByTestId("zoom").textContent).toBe("2");
  });

  it("syncs to the loaded document viewport on document:loaded", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.documentStore.updateViewport({ panX: 0, panY: 0, zoom: 2 });
    });
    expect(screen.getByTestId("zoom").textContent).toBe("2");

    const other = {
      ...createEmptyDocument({ name: "Other" }),
      viewport: { panX: 40, panY: 50, zoom: 0.5 },
    };

    act(() => {
      engine.documentStore.replaceDocument(other);
      engine.eventBus.emit("document:loaded", { documentId: other.id });
    });

    expect(screen.getByTestId("pan-x").textContent).toBe("40");
    expect(screen.getByTestId("pan-y").textContent).toBe("50");
    expect(screen.getByTestId("zoom").textContent).toBe("0.5");
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() =>
      engine.documentStore.updateViewport({ panX: 1, panY: 1, zoom: 1 }),
    ).not.toThrow();
  });
});
