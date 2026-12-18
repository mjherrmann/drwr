// @vitest-environment jsdom
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import {
  BrowserIndexedDBRepository,
  DiagramEngine,
  DocumentSerializer,
  PluginHost,
  asDocumentId,
  createEmptyDocument,
  installRepositoryPersistence,
  type DocumentId,
} from "@drwr/core";

import { EngineProvider } from "../context/EngineContext";
import { useDocumentList } from "./useDocumentList";

afterEach(() => {
  cleanup();
});

function makePersistedEngine(dbName: string, docId: DocumentId, name: string): DiagramEngine {
  const pluginHost = new PluginHost();
  const serializer = new DocumentSerializer(
    pluginHost.nodeRegistry,
    pluginHost.connectorRegistry,
  );
  const repository = new BrowserIndexedDBRepository({ serializer, dbName });
  const engine = new DiagramEngine({
    pluginHost,
    document: createEmptyDocument({ id: docId, name }),
  });
  installRepositoryPersistence(engine, repository);
  return engine;
}

function Probe() {
  const documents = useDocumentList();
  return (
    <ul data-testid="doc-list">
      {documents.map((doc) => (
        <li key={doc.id} data-testid={`doc-${doc.id}`}>
          {doc.name}
        </li>
      ))}
    </ul>
  );
}

function renderProbe(engine: DiagramEngine) {
  return render(
    <EngineProvider engine={engine}>
      <Probe />
    </EngineProvider>,
  );
}

describe("useDocumentList", () => {
  it("loads documents from listDocuments on mount", async () => {
    const dbName = `use-doc-list-${crypto.randomUUID()}`;
    const engine = makePersistedEngine(dbName, asDocumentId("doc-a"), "Alpha");
    await engine.saveDocument();

    renderProbe(engine);

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toHaveTextContent("Alpha");
    });
  });

  it("refreshes when document:listChanged fires", async () => {
    const dbName = `use-doc-list-changed-${crypto.randomUUID()}`;
    const engine = makePersistedEngine(dbName, asDocumentId("doc-a"), "Alpha");
    await engine.saveDocument();
    renderProbe(engine);

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toBeInTheDocument();
    });

    await act(async () => {
      await engine.createDocument({ name: "Beta" });
    });

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toBeInTheDocument();
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });
  });

  it("refreshes when document:loaded fires after createDocument", async () => {
    const dbName = `use-doc-list-loaded-${crypto.randomUUID()}`;
    const engine = makePersistedEngine(dbName, asDocumentId("doc-a"), "Alpha");
    await engine.saveDocument();
    renderProbe(engine);

    await act(async () => {
      await engine.createDocument({ name: "Gamma" });
    });

    await waitFor(() => {
      expect(screen.getAllByRole("listitem")).toHaveLength(2);
    });
  });

  it("updates a document name when document:renamed fires", async () => {
    const dbName = `use-doc-list-renamed-${crypto.randomUUID()}`;
    const engine = makePersistedEngine(dbName, asDocumentId("doc-a"), "Alpha");
    await engine.saveDocument();
    renderProbe(engine);

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toHaveTextContent("Alpha");
    });

    act(() => {
      engine.renameDocument("Renamed");
    });

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toHaveTextContent("Renamed");
    });
  });

  it("unsubscribes on unmount without throwing", async () => {
    const dbName = `use-doc-list-unmount-${crypto.randomUUID()}`;
    const engine = makePersistedEngine(dbName, asDocumentId("doc-a"), "Alpha");
    await engine.saveDocument();
    const { unmount } = renderProbe(engine);

    await waitFor(() => {
      expect(screen.getByTestId("doc-doc-a")).toBeInTheDocument();
    });

    unmount();
    await expect(engine.createDocument({ name: "Other" })).resolves.toBeUndefined();
  });
});
