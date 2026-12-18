// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import "fake-indexeddb/auto";

import { EngineProvider } from "@drwr/react";

import {
  bootstrapDiagramEngine,
  createPersistedDiagramEngine,
} from "../bootstrap/useDiagramEngineBootstrap";
import { clearLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { clearOpenDocumentIds } from "../bootstrap/openDocumentSet";
import { OpenDocumentSetProvider } from "../bootstrap/OpenDocumentSetProvider";
import { DiagramSearch, SEARCH_DEBOUNCE_MS } from "./DiagramSearch";

afterEach(() => {
  cleanup();
  clearLastDocumentId();
  clearOpenDocumentIds();
});

beforeEach(() => {
  clearLastDocumentId();
  clearOpenDocumentIds();
});

async function renderSearch(dbName: string) {
  const engine = createPersistedDiagramEngine(dbName);
  const { openIds } = await bootstrapDiagramEngine(engine);
  engine.renameDocument("Alpha Flow");
  await engine.flushAutosave();
  await engine.createDocument({ name: "Beta" });
  await engine.updateDocumentMeta(engine.documentStore.getDocument().id, {
    description: "Payment webhook",
    tags: ["payments"],
  });
  await engine.flushAutosave();

  const view = render(
    <EngineProvider engine={engine}>
      <OpenDocumentSetProvider initialIds={openIds}>
        <DiagramSearch />
      </OpenDocumentSetProvider>
    </EngineProvider>,
  );
  return { engine, ...view };
}

describe("DiagramSearch", () => {
  it("does not show results before the first debounce", async () => {
    const dbName = `search-debounce-${crypto.randomUUID()}`;
    await renderSearch(dbName);

    const input = screen.getByRole("combobox", { name: "Search diagrams" });
    fireEvent.change(input, { target: { value: "Alpha" } });

    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, SEARCH_DEBOUNCE_MS + 30);
      });
    });

    expect(screen.getByRole("listbox")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Alpha Flow/ })).toBeInTheDocument();
  });

  it("matches description and opens a result", async () => {
    const dbName = `search-open-${crypto.randomUUID()}`;
    const { engine } = await renderSearch(dbName);

    const input = screen.getByRole("combobox", { name: "Search diagrams" });
    fireEvent.change(input, { target: { value: "webhook" } });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, SEARCH_DEBOUNCE_MS + 30);
      });
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name: /Beta/ }));
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().name).toBe("Beta");
    });
  });
});
