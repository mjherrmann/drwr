// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import fc from "fast-check";

import { DiagramEngine } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useGridSettings } from "./useGridSettings";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { gridUnitPx, snapEnabled, setSnapEnabled } = useGridSettings();
  return (
    <div>
      <span data-testid="grid-unit">{String(gridUnitPx)}</span>
      <span data-testid="snap-enabled">{String(snapEnabled)}</span>
      <button type="button" data-testid="toggle-off" onClick={() => setSnapEnabled(false)}>
        off
      </button>
      <button type="button" data-testid="toggle-on" onClick={() => setSnapEnabled(true)}>
        on
      </button>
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

describe("useGridSettings (Task 7.2)", () => {
  it("returns the document's initial grid settings", () => {
    const engine = new DiagramEngine();
    const grid = engine.documentStore.getDocument().grid;
    renderProbe(engine);

    expect(screen.getByTestId("grid-unit").textContent).toBe(String(grid.gridUnitPx));
    expect(screen.getByTestId("snap-enabled").textContent).toBe(String(grid.snapEnabled));
  });

  it("returns updated snapEnabled after grid:changed fires", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);
    expect(screen.getByTestId("snap-enabled").textContent).toBe("true");

    act(() => {
      engine.setGridSnapEnabled(false);
    });
    expect(screen.getByTestId("snap-enabled").textContent).toBe("false");
  });

  it("setSnapEnabled preserves gridUnitPx", () => {
    const engine = new DiagramEngine();
    const before = engine.documentStore.getDocument().grid.gridUnitPx;
    renderProbe(engine);

    act(() => {
      screen.getByTestId("toggle-off").click();
    });

    expect(engine.documentStore.getDocument().grid.gridUnitPx).toBe(before);
    expect(engine.documentStore.getDocument().grid.snapEnabled).toBe(false);
    expect(screen.getByTestId("grid-unit").textContent).toBe(String(before));
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.setGridSnapEnabled(false)).not.toThrow();
  });
});

describe("Property 13: Snap toggle UI sync (hook layer)", () => {
  it("hook consumers observe snapEnabled === v after setGridSnapEnabled(v)", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }), (toggles) => {
        const engine = new DiagramEngine();
        renderProbe(engine);

        for (const value of toggles) {
          act(() => {
            engine.setGridSnapEnabled(value);
          });
          expect(screen.getByTestId("snap-enabled").textContent).toBe(String(value));
          expect(engine.documentStore.getDocument().grid.snapEnabled).toBe(value);
        }

        cleanup();
      }),
      { numRuns: 25 },
    );
  });
});
