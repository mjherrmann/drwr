// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useHistoryState } from "./useHistoryState";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { canUndo, canRedo } = useHistoryState();
  return (
    <div>
      <span data-testid="can-undo">{String(canUndo)}</span>
      <span data-testid="can-redo">{String(canRedo)}</span>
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

describe("useHistoryState", () => {
  it("initial state matches engine canUndo/canRedo", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    expect(screen.getByTestId("can-undo").textContent).toBe(String(engine.canUndo()));
    expect(screen.getByTestId("can-redo").textContent).toBe(String(engine.canRedo()));
    expect(screen.getByTestId("can-undo").textContent).toBe("false");
    expect(screen.getByTestId("can-redo").textContent).toBe("false");
  });

  it("updates return values when history:changed fires (Property 10b)", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("history:changed", {
        canUndo: true,
        canRedo: false,
        pastCount: 1,
      });
    });
    expect(screen.getByTestId("can-undo").textContent).toBe("true");
    expect(screen.getByTestId("can-redo").textContent).toBe("false");

    act(() => {
      engine.eventBus.emit("history:changed", {
        canUndo: false,
        canRedo: true,
        pastCount: 0,
      });
    });
    expect(screen.getByTestId("can-undo").textContent).toBe("false");
    expect(screen.getByTestId("can-redo").textContent).toBe("true");
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    // Emitting after unmount must not throw (handler detached).
    expect(() =>
      engine.eventBus.emit("history:changed", {
        canUndo: true,
        canRedo: true,
        pastCount: 2,
      }),
    ).not.toThrow();
  });
});
