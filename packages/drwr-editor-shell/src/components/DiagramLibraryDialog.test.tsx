// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
import { DiagramLibraryDialog } from "./DiagramLibraryDialog";

afterEach(() => {
  cleanup();
  clearLastDocumentId();
  clearOpenDocumentIds();
});

beforeEach(() => {
  clearLastDocumentId();
  clearOpenDocumentIds();
});

async function renderLibrary(dbName: string) {
  const engine = createPersistedDiagramEngine(dbName);
  const { openIds } = await bootstrapDiagramEngine(engine);
  engine.renameDocument("Alpha");
  await engine.flushAutosave();
  await engine.createDocument({ name: "Beta" });
  await engine.flushAutosave();
  // Close Beta from open set so library still lists it; keep only Alpha open.
  const alphaId = (await engine.listDocuments()).find((d) => d.name === "Alpha")!.id;
  await engine.loadDocument(alphaId);

  const documents = await engine.listDocuments();
  const onClose = (): void => undefined;
  const view = render(
    <EngineProvider engine={engine}>
      <OpenDocumentSetProvider initialIds={[alphaId]}>
        <DiagramLibraryDialog documents={documents} onClose={onClose} />
      </OpenDocumentSetProvider>
    </EngineProvider>,
  );
  return { engine, alphaId, openIds, ...view };
}

describe("DiagramLibraryDialog", () => {
  it("lists all diagrams when the filter is empty", async () => {
    await renderLibrary(`lib-all-${crypto.randomUUID()}`);

    const list = await screen.findByRole("list", { name: "All diagrams" });
    await waitFor(() => {
      expect(within(list).getByText("Alpha")).toBeInTheDocument();
      expect(within(list).getByText("Beta")).toBeInTheDocument();
    });
    expect(screen.getByText(/2 diagrams/)).toBeInTheDocument();
  });

  it("opens a closed diagram when a row is clicked", async () => {
    const { engine, alphaId } = await renderLibrary(`lib-open-${crypto.randomUUID()}`);
    expect(engine.documentStore.getDocument().id).toBe(alphaId);

    const betaRow = await screen.findByRole("button", { name: /Beta/ });
    await act(async () => {
      fireEvent.click(betaRow);
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().name).toBe("Beta");
    });
  });

  it("filters the list as you type", async () => {
    await renderLibrary(`lib-filter-${crypto.randomUUID()}`);

    await screen.findByRole("button", { name: /Alpha/ });

    fireEvent.change(screen.getByRole("searchbox", { name: "Filter library" }), {
      target: { value: "bet" },
    });

    const list = screen.getByRole("list", { name: "All diagrams" });
    expect(within(list).getByText("Beta")).toBeInTheDocument();
    expect(within(list).queryByText("Alpha")).not.toBeInTheDocument();
  });
});
