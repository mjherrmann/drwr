// @vitest-environment jsdom
import "fake-indexeddb/auto";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EngineProvider } from "@drwr/react";

import {
  bootstrapDiagramEngine,
  createPersistedDiagramEngine,
} from "../bootstrap/useDiagramEngineBootstrap";
import { clearLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { OpenDocumentSetProvider } from "../bootstrap/OpenDocumentSetProvider";
import * as trackEventModule from "../analytics/trackEvent";
import * as downloadFileModule from "../utils/downloadFile";
import { ExportImageDialog, filenameWithFormat } from "./ExportImageDialog";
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
  vi.clearAllMocks();
});

beforeEach(() => {
  clearLastDocumentId();
});

describe("filenameWithFormat", () => {
  it("swaps the image extension when the format changes", () => {
    expect(filenameWithFormat("My Diagram.png", "svg")).toBe("My Diagram.svg");
    expect(filenameWithFormat("My Diagram.svg", "png")).toBe("My Diagram.png");
    expect(filenameWithFormat("My Diagram.png", "jpeg")).toBe("My Diagram.jpg");
    expect(filenameWithFormat("My Diagram.jpg", "webp")).toBe("My Diagram.webp");
    expect(filenameWithFormat("My Diagram.jpeg", "png")).toBe("My Diagram.png");
  });

  it("sanitizes invalid filename characters", () => {
    expect(filenameWithFormat("a/b:c*.png", "png")).toBe("a-b-c-.png");
  });
});

describe("ExportImageDialog", () => {
  async function renderDialog(documentName = "Diagram") {
    const engine = createPersistedDiagramEngine(`export-image-${crypto.randomUUID()}`);
    await bootstrapDiagramEngine(engine);
    engine.renameDocument(documentName);

    const onClose = vi.fn();
    const view = render(
      <ToastProvider>
        <EngineProvider engine={engine}>
          <ExportImageDialog engine={engine} documentName={documentName} onClose={onClose} />
        </EngineProvider>
      </ToastProvider>,
    );
    return { engine, onClose, ...view };
  }

  it("renders format, filename, and background controls", async () => {
    await renderDialog("Ship Plan");

    expect(screen.getByRole("dialog", { name: "Export Image" })).toBeInTheDocument();
    expect(screen.getByLabelText("Image format")).toHaveValue("png");
    expect(screen.getByLabelText("File name")).toHaveValue("Ship Plan.png");
    expect(screen.getByRole("radio", { name: "Transparent" })).toBeChecked();
    expect(screen.queryByLabelText("Background colour")).not.toBeInTheDocument();
  });

  it("updates the filename extension when format changes", async () => {
    await renderDialog("Ship Plan");

    fireEvent.change(screen.getByLabelText("Image format"), { target: { value: "svg" } });
    expect(screen.getByLabelText("File name")).toHaveValue("Ship Plan.svg");
  });

  it("shows the colour picker when colour background is selected", async () => {
    await renderDialog();

    fireEvent.click(screen.getByRole("radio", { name: "Colour" }));
    expect(screen.getByLabelText("Background colour")).toBeInTheDocument();
  });

  it("disables transparent background for JPEG and shows the colour picker", async () => {
    await renderDialog();

    fireEvent.change(screen.getByLabelText("Image format"), { target: { value: "jpeg" } });
    expect(screen.getByLabelText("File name")).toHaveValue("Diagram.jpg");
    expect(screen.getByRole("radio", { name: /Transparent/ })).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Colour" })).toBeChecked();
    expect(screen.getByLabelText("Background colour")).toBeInTheDocument();
  });

  it("exports SVG with a solid background and closes", async () => {
    const trackSpy = vi.spyOn(trackEventModule, "trackEvent");
    const { onClose } = await renderDialog("Wireframe");

    fireEvent.change(screen.getByLabelText("Image format"), { target: { value: "svg" } });
    fireEvent.click(screen.getByRole("radio", { name: "Colour" }));
    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(() => {
      expect(downloadFileMock).toHaveBeenCalledTimes(1);
    });

    const [payload, filename, mimeType] = downloadFileMock.mock.calls[0]!;
    expect(filename).toBe("Wireframe.svg");
    expect(mimeType).toBe("image/svg+xml");
    expect(typeof payload).toBe("string");
    expect(payload as string).toContain('data-export-background="true"');
    expect(payload as string).toContain('fill="#ffffff"');
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(trackSpy).toHaveBeenCalledWith("image_exported", { format: "svg" });
  });

  it("tracks app_error on export failure without image_exported", async () => {
    const trackSpy = vi.spyOn(trackEventModule, "trackEvent");
    downloadFileMock.mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    await renderDialog("Fail");

    fireEvent.change(screen.getByLabelText("Image format"), { target: { value: "svg" } });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Export failed");
    });
    expect(trackSpy).toHaveBeenCalledWith(
      "app_error",
      expect.objectContaining({ error_source: "export_ui" }),
    );
    expect(trackSpy).not.toHaveBeenCalledWith("image_exported", expect.anything());
  });

  it("exports SVG transparently when background is transparent", async () => {
    await renderDialog("Clear");

    fireEvent.change(screen.getByLabelText("Image format"), { target: { value: "svg" } });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));

    await waitFor(() => {
      expect(downloadFileMock).toHaveBeenCalledTimes(1);
    });

    const [payload] = downloadFileMock.mock.calls[0]!;
    expect(payload as string).not.toContain("data-export-background");
  });

  it("closes on Cancel without downloading", async () => {
    const { onClose } = await renderDialog();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(downloadFileMock).not.toHaveBeenCalled();
  });
});

describe("ExportImportMenu — Export Image…", () => {
  it("opens the export image dialog from the File menu", async () => {
    const engine = createPersistedDiagramEngine(`menu-image-${crypto.randomUUID()}`);
    const { openIds } = await bootstrapDiagramEngine(engine);

    render(
      <ToastProvider>
        <EngineProvider engine={engine}>
          <OpenDocumentSetProvider initialIds={openIds}>
            <ExportImportMenu />
          </OpenDocumentSetProvider>
        </EngineProvider>
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "File" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Export Image…" }));

    expect(screen.getByRole("dialog", { name: "Export Image" })).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
