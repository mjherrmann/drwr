// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { DiagramEngine } from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useDocumentMeta } from "./useDocumentMeta";

afterEach(() => {
  cleanup();
});

function Probe() {
  const { id, name } = useDocumentMeta();
  return (
    <div>
      <span data-testid="doc-id">{id}</span>
      <span data-testid="doc-name">{name}</span>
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

describe("useDocumentMeta", () => {
  it("returns the initial document id and name", () => {
    const engine = new DiagramEngine();
    const doc = engine.documentStore.getDocument();
    renderProbe(engine);

    expect(screen.getByTestId("doc-id").textContent).toBe(doc.id);
    expect(screen.getByTestId("doc-name").textContent).toBe(doc.name);
  });

  it("updates after document:renamed", () => {
    const engine = new DiagramEngine();
    renderProbe(engine);

    act(() => {
      engine.renameDocument("Renamed");
    });

    expect(screen.getByTestId("doc-name").textContent).toBe("Renamed");
    expect(engine.documentStore.getDocument().name).toBe("Renamed");
  });

  it("updates after document:loaded", () => {
    const engine = new DiagramEngine();
    const other = engine.documentStore.getDocument();
    renderProbe(engine);

    act(() => {
      engine.eventBus.emit("document:loaded", { documentId: other.id });
    });

    expect(screen.getByTestId("doc-id").textContent).toBe(other.id);
  });

  it("unsubscribes from the bus on unmount", () => {
    const engine = new DiagramEngine();
    const { unmount } = renderProbe(engine);
    unmount();

    expect(() => engine.renameDocument("After unmount")).not.toThrow();
  });
});
