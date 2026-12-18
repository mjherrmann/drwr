// @vitest-environment jsdom
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { asDocumentId, asNodeId, createAddNodeCommand, documentsDeepEqual } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import {
  bootstrapDiagramEngine,
  createPersistedDiagramEngine,
} from "../bootstrap/useDiagramEngineBootstrap";
import { clearLastDocumentId, writeLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { clearOpenDocumentIds, readOpenDocumentIds } from "../bootstrap/openDocumentSet";
import { OpenDocumentSetProvider, useOpenDocumentSet } from "../bootstrap/OpenDocumentSetProvider";
import { ToastProvider } from "../toast/ToastProvider";
import { DocumentTabs } from "./DocumentTabs";
import {
  getCollabAuthProviders,
  setCollabAuthProviders,
  resetCollabAuthProvidersForTests,
} from "../features/collabAuthBridge";
import {
  resetDiagramImageAssetsPolicyForTests,
  setDiagramImageAssetsPolicy,
  type DiagramImageAssetsPolicy,
} from "../features/diagramImageAssetsPolicy";
import { registerHooks, resetHooksForTests, pluginHooks } from "../features/pluginHookRegistry";

function remoteDeleteImagePolicy(): DiagramImageAssetsPolicy {
  return {
    resolveUploadContext: () => null,
    resolveDownloadContext: () => null,
    requiresThinAssets: () => false,
    thinAssetRequiredError: () => new Error("thin"),
    beforeLocalDiagramDelete: async (diagramId) => {
      const ownerUserId = getCollabAuthProviders().getOwnerUserId?.() ?? null;
      if (typeof ownerUserId !== "string" || ownerUserId.trim().length === 0) {
        return { proceed: true };
      }
      return pluginHooks.deleteRemoteDiagram(ownerUserId.trim(), String(diagramId));
    },
    allowsLocalDiagramDelete: (result) => {
      if (result.proceed) return true;
      const message = result.message;
      if (typeof message !== "string") return false;
      if (/not found/i.test(message)) return true;
      return /live collaboration session/i.test(message);
    },
  };
}

afterEach(() => {
  cleanup();
  clearLastDocumentId();
  clearOpenDocumentIds();
  resetHooksForTests();
  resetCollabAuthProvidersForTests();
  resetDiagramImageAssetsPolicyForTests();
  vi.useRealTimers();
});

beforeEach(() => {
  clearLastDocumentId();
  clearOpenDocumentIds();
});

async function renderTabs(dbName: string) {
  const engine = createPersistedDiagramEngine(dbName);
  const { openIds } = await bootstrapDiagramEngine(engine);

  const view = render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <OpenDocumentSetProvider initialIds={openIds}>
          <DocumentTabs />
        </OpenDocumentSetProvider>
      </EngineProvider>
    </ToastProvider>,
  );

  await waitFor(() => {
    expect(screen.getAllByRole("tab")).toHaveLength(1);
  });

  return { engine, ...view };
}

function tabByName(name: string): HTMLElement {
  const tabs = screen.getAllByRole("tab");
  const match = tabs.find((tab) => within(tab).queryByText(name) !== null);
  if (match === undefined) {
    throw new Error(`No tab found with label "${name}"`);
  }
  return match;
}

/** Click +, wait for the new tab, dismiss auto-rename when the test does not need it. */
async function createTabAndDismissRename(): Promise<void> {
  const before = screen.getAllByRole("tab").length;
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "New document" }));
  });
  await waitFor(() => {
    expect(screen.getAllByRole("tab")).toHaveLength(before + 1);
  });
  const renameInput = screen.queryByRole("textbox", { name: "Rename document" });
  if (renameInput !== null) {
    await act(async () => {
      fireEvent.keyDown(renameInput, { key: "Escape" });
    });
  }
  await waitFor(() => {
    expect(screen.queryByRole("textbox", { name: "Rename document" })).not.toBeInTheDocument();
  });
}

describe("DocumentTabs", () => {
  it("creates a new tab when + is clicked", async () => {
    const dbName = `tabs-create-${crypto.randomUUID()}`;
    await renderTabs(dbName);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "New document" }));
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(2);
    });
    const renameInput = screen.getByRole("textbox", { name: "Rename document" });
    expect(renameInput).toHaveFocus();
    expect(screen.getByRole("tab", { selected: true })).toContainElement(renameInput);
  });

  it("switches tabs and updates the active document", async () => {
    const dbName = `tabs-switch-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);
    const firstId = engine.documentStore.getDocument().id;

    await createTabAndDismissRename();

    const secondId = engine.documentStore.getDocument().id;
    expect(secondId).not.toBe(firstId);

    const firstTab = tabByName("Untitled");
    await act(async () => {
      fireEvent.click(firstTab);
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().id).toBe(firstId);
    });
    expect(firstTab).toHaveAttribute("aria-selected", "true");
  });

  it("renames the active tab on double-click and commit", async () => {
    const dbName = `tabs-rename-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const tab = tabByName("Untitled");
    await act(async () => {
      fireEvent.doubleClick(tab);
    });

    const input = screen.getByRole("textbox", { name: "Rename document" });
    await act(async () => {
      fireEvent.change(input, { target: { value: "My Diagram" } });
      fireEvent.blur(input);
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().name).toBe("My Diagram");
    });
    expect(within(tab).getByText("My Diagram")).toBeInTheDocument();
  });

  it("starts rename on the new tab after create and commits the name", async () => {
    const dbName = `tabs-create-rename-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "New document" }));
    });

    const input = await screen.findByRole("textbox", { name: "Rename document" });
    expect(input).toHaveFocus();

    await act(async () => {
      fireEvent.change(input, { target: { value: "Fresh Diagram" } });
      fireEvent.keyDown(input, { key: "Enter" });
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().name).toBe("Fresh Diagram");
    });
    expect(screen.getByText("Fresh Diagram")).toBeInTheDocument();
  });

  it("closes a non-empty tab on click without deleting from the library", async () => {
    const dbName = `tabs-close-click-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const squareDef = engine.pluginHost.nodeRegistry.get("square")!;
    const node = squareDef.createDefault({
      id: asNodeId("keep-node"),
      bounds: { x: 10, y: 20, width: 80, height: 80 },
    });
    engine.execute(createAddNodeCommand(node));
    await engine.flushAutosave();
    const closedId = engine.documentStore.getDocument().id;

    await createTabAndDismissRename();

    const firstTab = tabByName("Untitled");
    const closeFirst = within(firstTab).getByRole("button", {
      name: "Close Untitled",
    });

    await act(async () => {
      fireEvent.click(closeFirst);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((doc) => doc.id === closedId)).toBe(true);
    });
    expect(readOpenDocumentIds()).not.toContain(closedId);
  });

  it("deletes an empty diagram when its tab is closed", async () => {
    const dbName = `tabs-close-empty-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await createTabAndDismissRename();

    const firstTab = tabByName("Untitled");
    const closedId = (await engine.listDocuments()).find((doc) => doc.name === "Untitled")!.id;
    const closeFirst = within(firstTab).getByRole("button", {
      name: "Close Untitled",
    });

    await act(async () => {
      fireEvent.click(closeFirst);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((doc) => doc.id === closedId)).toBe(false);
    });
  });

  it("serializes closing multiple empty same-named tabs without hanging", async () => {
    const dbName = `tabs-close-dup-empty-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    // Three empty duplicates with the same display name (rename does not disambiguate).
    for (let i = 0; i < 3; i += 1) {
      await createTabAndDismissRename();
      engine.renameDocument("Prod Onboard");
      await engine.flushAutosave();
    }

    await waitFor(() => {
      expect(screen.getAllByRole("tab").length).toBeGreaterThanOrEqual(4);
    });

    const prodTabs = screen
      .getAllByRole("tab")
      .filter((tab) => within(tab).queryByText("Prod Onboard") !== null);
    expect(prodTabs).toHaveLength(3);

    const deletedIds = (await engine.listDocuments())
      .filter((doc) => doc.name === "Prod Onboard")
      .map((doc) => doc.id);
    expect(deletedIds).toHaveLength(3);

    await act(async () => {
      for (const tab of prodTabs) {
        fireEvent.click(within(tab).getByRole("button", { name: "Close Prod Onboard" }));
      }
    });

    await waitFor(() => {
      expect(
        screen.queryAllByRole("tab").filter((tab) => within(tab).queryByText("Prod Onboard") !== null),
      ).toHaveLength(0);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      for (const id of deletedIds) {
        expect(docs.some((doc) => doc.id === id)).toBe(false);
      }
    });
    expect(screen.getAllByRole("tab").length).toBeGreaterThanOrEqual(1);
  });

  it("closes a non-active tab on click", async () => {
    const dbName = `tabs-close-inactive-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await createTabAndDismissRename();

    const activeId = engine.documentStore.getDocument().id;
    const firstTab = tabByName("Untitled");
    const closeFirst = within(firstTab).getByRole("button", {
      name: "Close Untitled",
    });

    await act(async () => {
      fireEvent.click(closeFirst);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    expect(engine.documentStore.getDocument().id).toBe(activeId);
  });

  it("closes the active tab by switching to a sibling first", async () => {
    const dbName = `tabs-close-active-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await createTabAndDismissRename();

    const activeTab = screen.getByRole("tab", { selected: true });
    const activeName = within(activeTab).getByText(/Untitled/).textContent ?? "Untitled";
    const closeActive = within(activeTab).getByRole("button", {
      name: `Close ${activeName}`,
    });

    await act(async () => {
      fireEvent.click(closeActive);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    expect(engine.documentStore.getDocument().name).toBe("Untitled");
  });

  it("deletes a document from the tab context menu", async () => {
    const dbName = `tabs-delete-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await createTabAndDismissRename();

    const firstTab = tabByName("Untitled");
    const deletedId = (await engine.listDocuments()).find((doc) => doc.name === "Untitled")!.id;

    await act(async () => {
      fireEvent.contextMenu(firstTab);
    });
    expect(screen.queryByRole("menuitem", { name: "Share" })).not.toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Copy share URL" })).not.toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((doc) => doc.id === deletedId)).toBe(false);
    });
  });

  it("deletes the local tab when remote delete is blocked by a live session", async () => {
    const dbName = `tabs-delete-session-active-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const deletedId = engine.documentStore.getDocument().id;
    const doc = engine.documentStore.getDocument();
    engine.documentStore.replaceDocument({
      ...doc,
      meta: {
        ...doc.meta,
        sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
      },
    });
    await engine.flushAutosave();

    setCollabAuthProviders({ getOwnerUserId: () => "owner-1" });
    setDiagramImageAssetsPolicy(remoteDeleteImagePolicy());
    registerHooks({
      deleteRemoteDiagram: async () => ({
        proceed: false,
        message:
          "Could not delete while a live collaboration session is still active",
      }),
    });

    const tab = tabByName("Untitled");
    await act(async () => {
      fireEvent.contextMenu(tab);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((d) => d.id === deletedId)).toBe(false);
    });
  });

  it("deletes a locally sticky-shared diagram when remote returns not found", async () => {
    const dbName = `tabs-delete-sticky-404-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const deletedId = engine.documentStore.getDocument().id;
    const doc = engine.documentStore.getDocument();
    engine.documentStore.replaceDocument({
      ...doc,
      meta: {
        ...doc.meta,
        sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
      },
    });
    await engine.flushAutosave();

    setCollabAuthProviders({ getOwnerUserId: () => "owner-1" });
    setDiagramImageAssetsPolicy(remoteDeleteImagePolicy());
    registerHooks({
      deleteRemoteDiagram: async () => ({
        proceed: false,
        message: "Diagram not found",
      }),
    });

    const tab = tabByName("Untitled");
    await act(async () => {
      fireEvent.contextMenu(tab);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });

    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((d) => d.id === deletedId)).toBe(false);
    });
  });

  it("still deletes locally when document activate hits a signaling error", async () => {
    const dbName = `tabs-delete-signaling-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    await createTabAndDismissRename();

    const deletedId = engine.documentStore.getDocument().id;
    const doc = engine.documentStore.getDocument();
    engine.documentStore.replaceDocument({
      ...doc,
      meta: { ...doc.meta, sessionId: "AQEBAQEBAQEBAQEBAQEBAQ" },
    });
    await engine.flushAutosave();

    setCollabAuthProviders({ getOwnerUserId: () => "owner-1" });
    setDiagramImageAssetsPolicy(remoteDeleteImagePolicy());
    registerHooks({
      deleteRemoteDiagram: async () => ({ proceed: true }),
      onDocumentActivated: async () => {
        throw new Error("signaling_error");
      },
    });

    const activeTab = screen.getByRole("tab", { selected: true });
    await act(async () => {
      fireEvent.contextMenu(activeTab);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: "Delete" }));
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((d) => d.id === deletedId)).toBe(false);
    });
  });

});

describe("Property 2: Tab switch does not lose edits", () => {
  it("persists edits across tab switches via flushAutosave", async () => {
    const dbName = `tabs-persist-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const squareDef = engine.pluginHost.nodeRegistry.get("square")!;
    const node = squareDef.createDefault({
      id: asNodeId("persist-node"),
      bounds: { x: 10, y: 20, width: 80, height: 80 },
    });
    engine.execute(createAddNodeCommand(node));
    const savedDoc = structuredClone(engine.documentStore.getDocument());

    await createTabAndDismissRename();
    expect(engine.documentStore.getDocument().nodes).toHaveLength(0);

    const firstTab = tabByName("Untitled");
    await act(async () => {
      fireEvent.click(firstTab);
    });

    await waitFor(() => {
      expect(documentsDeepEqual(engine.documentStore.getDocument(), savedDoc)).toBe(true);
    });
  });

  it("opens a new tab when a guest shared copy is adopted and opened", async () => {
    const dbName = `tabs-guest-join-${crypto.randomUUID()}`;
    const engine = createPersistedDiagramEngine(dbName);
    const { openIds } = await bootstrapDiagramEngine(engine);
    const previousId = engine.documentStore.getDocument().id;

    function GuestJoinOpenBridge() {
      const { openDocument } = useOpenDocumentSet();
      return (
        <button
          type="button"
          aria-label="Open joined document"
          onClick={() => {
            openDocument(engine.documentStore.getDocument().id);
            writeLastDocumentId(engine.documentStore.getDocument().id);
          }}
        />
      );
    }

    render(
      <ToastProvider>
        <EngineProvider engine={engine}>
          <OpenDocumentSetProvider initialIds={openIds}>
            <DocumentTabs />
            <GuestJoinOpenBridge />
          </OpenDocumentSetProvider>
        </EngineProvider>
      </ToastProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });

    await act(async () => {
      await engine.adoptGuestSharedCopy(
        {
          ...engine.documentStore.getDocument(),
          id: asDocumentId("host-remote-id"),
          name: "Joined Shared",
          nodes: [],
          connectors: [],
        },
        {
          sessionId: "AQEBAQEBAQEBAQEBAQEBAQ",
          sharedFrom: {
            hostDocumentId: asDocumentId("host-remote-id"),
            joinedAt: "2026-01-01T00:00:00.000Z",
            sessionFingerprint: "AQEBAQEBAQEB",
          },
        },
      );
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open joined document" }));
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(2);
    });
    expect(tabByName("Joined Shared")).toHaveAttribute("aria-selected", "true");
    expect(engine.documentStore.getDocument().id).not.toBe(previousId);
    expect(readOpenDocumentIds()).toContain(engine.documentStore.getDocument().id);
    expect(readOpenDocumentIds()).toContain(previousId);
  });
});

describe("Property 7: Open set never empty after close", () => {
  it("creates a replacement document when closing the last tab and deletes it if empty", async () => {
    const dbName = `tabs-last-close-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);
    const closingId = engine.documentStore.getDocument().id;

    const tab = tabByName("Untitled");
    const close = within(tab).getByRole("button", { name: "Close Untitled" });

    await act(async () => {
      fireEvent.click(close);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(() => {
      expect(engine.documentStore.getDocument().id).not.toBe(closingId);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.length).toBeGreaterThanOrEqual(1);
      expect(docs.some((doc) => doc.id === closingId)).toBe(false);
    });
  });

  it("keeps a non-empty last tab in the library after close-and-replace", async () => {
    const dbName = `tabs-last-close-keep-${crypto.randomUUID()}`;
    const { engine } = await renderTabs(dbName);

    const squareDef = engine.pluginHost.nodeRegistry.get("square")!;
    const node = squareDef.createDefault({
      id: asNodeId("last-keep-node"),
      bounds: { x: 10, y: 20, width: 80, height: 80 },
    });
    engine.execute(createAddNodeCommand(node));
    await engine.flushAutosave();
    const closingId = engine.documentStore.getDocument().id;

    const tab = tabByName("Untitled");
    const close = within(tab).getByRole("button", { name: "Close Untitled" });

    await act(async () => {
      fireEvent.click(close);
    });

    await waitFor(() => {
      expect(screen.getAllByRole("tab")).toHaveLength(1);
    });
    await waitFor(() => {
      expect(engine.documentStore.getDocument().id).not.toBe(closingId);
    });
    await waitFor(async () => {
      const docs = await engine.listDocuments();
      expect(docs.some((doc) => doc.id === closingId)).toBe(true);
    });
  });
});
