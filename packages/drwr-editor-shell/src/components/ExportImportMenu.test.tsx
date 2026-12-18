// @vitest-environment jsdom
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { asNodeId, createAddNodeCommand, documentsDeepEqual } from "@drwr/core";
import { EngineProvider } from "@drwr/react";

import {
  bootstrapDiagramEngine,
  createPersistedDiagramEngine,
} from "../bootstrap/useDiagramEngineBootstrap";
import { clearLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { clearOpenDocumentIds } from "../bootstrap/openDocumentSet";
import { OpenDocumentSetProvider } from "../bootstrap/OpenDocumentSetProvider";
import * as downloadFileModule from "../utils/downloadFile";
import { ExportImportMenu } from "./ExportImportMenu";
import { ToastProvider } from "../toast/ToastProvider";

vi.mock("../utils/downloadFile", async (importOriginal) => {
  const actual = await importOriginal<typeof downloadFileModule>();
  return {
    ...actual,
    downloadFile: vi.fn(),
  };
});

const downloadFileMock = vi.mocked(downloadFileModule.downloadFile);

afterEach(() => {
  cleanup();
  clearLastDocumentId();
  clearOpenDocumentIds();
  vi.clearAllMocks();
});

beforeEach(() => {
  clearLastDocumentId();
  clearOpenDocumentIds();
});

async function renderMenu(dbName: string, documentName?: string) {
  const engine = createPersistedDiagramEngine(dbName);
  const { openIds } = await bootstrapDiagramEngine(engine);

  if (documentName !== undefined) {
    engine.renameDocument(documentName);
  }

  const view = render(
    <ToastProvider>
      <EngineProvider engine={engine}>
        <OpenDocumentSetProvider initialIds={openIds}>
          <ExportImportMenu />
        </OpenDocumentSetProvider>
      </EngineProvider>
    </ToastProvider>,
  );

  return { engine, ...view };
}

function openFileMenu(): void {
  fireEvent.click(screen.getByRole("button", { name: "File" }));
}

describe("ExportImportMenu — export JSON", () => {
  it("downloads pretty-printed serializer output with the expected filename", async () => {
    const dbName = `export-json-${crypto.randomUUID()}`;
    const { engine } = await renderMenu(dbName, 'My/Diagram: "v1"');

    openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Export JSON" }));

    expect(downloadFileMock).toHaveBeenCalledTimes(1);
    const [payload, filename, mimeType] = downloadFileMock.mock.calls[0]!;
    expect(filename).toBe("My-Diagram- -v1-.drwr.json");
    expect(mimeType).toBe("application/json");
    expect(typeof payload).toBe("string");

    const parsed = JSON.parse(payload as string);
    const expected = engine.getDocumentSerializer().serialize(engine.documentStore.getDocument());
    expect(parsed).toEqual(expected);
    expect(payload).toContain("\n");
  });
});

describe("ExportImportMenu — export draw.io", () => {
  it("downloads mxfile XML with the expected filename", async () => {
    const dbName = `export-drawio-${crypto.randomUUID()}`;
    await renderMenu(dbName, "Flow Chart");

    openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Export draw.io" }));

    expect(downloadFileMock).toHaveBeenCalledTimes(1);
    const [payload, filename, mimeType] = downloadFileMock.mock.calls[0]!;
    expect(filename).toBe("Flow Chart.drawio");
    expect(mimeType).toBe("application/vnd.jgraph.mxfile");
    expect(typeof payload).toBe("string");
    expect(payload).toContain("<mxfile ");
    expect(payload).toContain("<mxGraphModel");
  });
});

describe("ExportImportMenu — export template group", () => {
  it("opens a chooser dialog and exports the selected group", async () => {
    const dbName = `export-tmpl-group-${crypto.randomUUID()}`;
    const { engine } = await renderMenu(dbName);
    const catalog = engine.templateCatalog;
    expect(catalog).not.toBeNull();

    const {
      TEMPLATE_DEFINITION_VERSION,
      asCustomPaletteGroupId,
      asTemplateId,
      createCustomPaletteGroup,
    } = await import("@drwr/core");

    const group = await createCustomPaletteGroup(catalog!, "Network icons", {
      allocateId: () => asCustomPaletteGroupId("tpg_file_export"),
    });
    await catalog!.upsert({
      version: TEMPLATE_DEFINITION_VERSION,
      id: asTemplateId("tmpl_file_export"),
      name: "Router pair",
      createdAt: "2026-07-18T00:00:00.000Z",
      updatedAt: "2026-07-18T00:00:00.000Z",
      customGroupId: group.id,
      snapshot: { nodes: [], connectors: [], groups: [], topLayerRefs: [] },
    });

    openFileMenu();
    await waitFor(() => {
      expect(screen.getByTestId("export-template-group")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByRole("menuitem", { name: "Export Template Group…" }));

    await waitFor(() => {
      expect(screen.getByTestId("export-template-group-dialog")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByLabelText(/Network icons/)).toBeChecked();
    });

    fireEvent.click(screen.getByTestId("export-template-group-confirm"));

    await waitFor(() => {
      expect(downloadFileMock).toHaveBeenCalledTimes(1);
    });
    const [payload, filename, mimeType] = downloadFileMock.mock.calls[0]!;
    expect(filename).toBe("Network-icons.drwr-template-group.json");
    expect(mimeType).toBe("application/json");
    const parsed = JSON.parse(payload as string);
    expect(parsed.kind).toBe("drwr.customPaletteGroup");
    expect(parsed.group.name).toBe("Network icons");
    expect(parsed.templates).toHaveLength(1);
  });

  it("disables Export Template Group when the catalog is empty", async () => {
    const dbName = `export-tmpl-empty-${crypto.randomUUID()}`;
    await renderMenu(dbName);
    openFileMenu();
    await waitFor(() => {
      expect(screen.getByTestId("export-template-group")).toBeDisabled();
    });
  });
});

describe("ExportImportMenu — import template group", () => {
  it("offers Import Template Group in the File menu and imports a valid export", async () => {
    const dbName = `import-tmpl-group-${crypto.randomUUID()}`;
    const { engine } = await renderMenu(dbName);
    const catalog = engine.templateCatalog;
    expect(catalog).not.toBeNull();

    const {
      TEMPLATE_DEFINITION_VERSION,
      asTemplateId,
      encodeCustomGroupExport,
      asCustomPaletteGroupId,
    } = await import("@drwr/core");

    const group = {
      id: asCustomPaletteGroupId("tpg_export"),
      name: "Network icons",
      createdAt: "2026-07-18T00:00:00.000Z",
      updatedAt: "2026-07-18T00:00:00.000Z",
    };
    const envelope = encodeCustomGroupExport({
      group,
      templates: [
        {
          version: TEMPLATE_DEFINITION_VERSION,
          id: asTemplateId("tmpl_src"),
          name: "Router pair",
          createdAt: "2026-07-18T00:00:00.000Z",
          updatedAt: "2026-07-18T00:00:00.000Z",
          customGroupId: group.id,
          snapshot: { nodes: [], connectors: [], groups: [], topLayerRefs: [] },
        },
      ],
    });

    openFileMenu();
    expect(
      screen.getByRole("menuitem", { name: "Import Template Group…" }),
    ).toBeInTheDocument();

    const input = screen.getByTestId("template-group-import-input") as HTMLInputElement;
    const file = new File([JSON.stringify(envelope)], "network.drwr-template-group.json", {
      type: "application/json",
    });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });

    await waitFor(async () => {
      expect(await catalog!.listGroups()).toHaveLength(1);
      expect(await catalog!.list()).toHaveLength(1);
    });
    expect(screen.getByRole("status")).toHaveTextContent(/Imported group/);
  });
});

describe("ExportImportMenu — import JSON", () => {
  it("imports exported JSON as a new document with equal content aside from id", async () => {
    const dbName = `import-roundtrip-${crypto.randomUUID()}`;
    const { engine } = await renderMenu(dbName, "Round trip");

    const squareDef = engine.pluginHost.nodeRegistry.get("square")!;
    const node = squareDef.createDefault({
      id: asNodeId("export-node"),
      bounds: { x: 10, y: 20, width: 60, height: 60 },
    });
    engine.execute(createAddNodeCommand(node));

    const original = structuredClone(engine.documentStore.getDocument());
    const exported = engine.getDocumentSerializer().serialize(original);
    const json = JSON.stringify(exported, null, 2);

    openFileMenu();
    const input = document.querySelector(
      'input[type="file"].export-import-menu__file-input',
    ) as HTMLInputElement;

    const file = new File([json], "round-trip.drwr.json", { type: "application/json" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });

    await waitFor(() => {
      expect(engine.documentStore.getDocument().id).not.toBe(original.id);
    });

    const imported = engine.documentStore.getDocument();
    const expected = engine.getDocumentSerializer().deserialize(exported);
    expect(documentsDeepEqual({ ...imported, id: expected.id, name: expected.name }, expected)).toBe(
      true,
    );
  });

  it("does not change the active document when import JSON is malformed", async () => {
    const dbName = `import-malformed-${crypto.randomUUID()}`;
    const { engine } = await renderMenu(dbName, "Stable");

    const before = structuredClone(engine.documentStore.getDocument());
    const input = document.querySelector(
      'input[type="file"].export-import-menu__file-input',
    ) as HTMLInputElement;

    const file = new File(["{ not valid json"], "bad.drwr.json", { type: "application/json" });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });

    await waitFor(() => {
      expect(screen.getByRole("status")).toHaveTextContent("Invalid diagram file");
    });
    expect(documentsDeepEqual(engine.documentStore.getDocument(), before)).toBe(true);
    errorSpy.mockRestore();
  });
});
