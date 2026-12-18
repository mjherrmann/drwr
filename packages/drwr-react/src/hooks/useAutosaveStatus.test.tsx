// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DiagramEngine, asDocumentId } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useAutosaveStatus } from "./useAutosaveStatus";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Probe() {
  const status = useAutosaveStatus();
  return <span data-testid="autosave-status">{status}</span>;
}

function renderProbe(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <Probe />
    </EngineProvider>,
  );
}

describe("useAutosaveStatus", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("starts in idle state", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);
    expect(screen.getByTestId("autosave-status").textContent).toBe("idle");
  });

  it("transitions saving → saved → idle on save lifecycle events", async () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("document:saveStarted", { documentId: asDocumentId("doc-test") });
    });
    expect(screen.getByTestId("autosave-status").textContent).toBe("saving");

    act(() => {
      engine.eventBus.emit("document:saved", { documentId: asDocumentId("doc-test") });
    });
    expect(screen.getByTestId("autosave-status").textContent).toBe("saved");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(screen.getByTestId("autosave-status").textContent).toBe("idle");
  });

  it("enters error state when save fails", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("document:saveFailed", {
        documentId: asDocumentId("doc-test"),
        error: new DOMException("Quota exceeded", "QuotaExceededError"),
      });
    });

    expect(screen.getByTestId("autosave-status").textContent).toBe("error");
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => {
      engine.eventBus.emit("document:saveStarted", { documentId: asDocumentId("doc-test") });
    }).not.toThrow();
  });
});
