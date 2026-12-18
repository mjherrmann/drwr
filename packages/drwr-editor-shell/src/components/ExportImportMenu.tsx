import { useCallback, useEffect, useRef, useState } from "react";

import {
  decodeCustomGroupExport,
  importCustomGroupExport,
} from "@drwr/core";
import { exportToDrawio } from "@drwr/plugin-export-drawio";
import { useDiagramEngine, useDocumentMeta } from "@drwr/react";

import { useToast } from "../toast/ToastProvider";
import { useOpenDocumentSet } from "../bootstrap/OpenDocumentSetProvider";
import { writeLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { pluginHooks } from "../features/pluginHookRegistry";
import { buildExportFilename, downloadFile } from "../utils/downloadFile";
import { importErrorMessage } from "../utils/importErrorMessage";
import { ExportImageDialog } from "./ExportImageDialog";
import { ExportTemplateGroupDialog } from "./ExportTemplateGroupDialog";
import { DiagramLibraryDialog } from "./DiagramLibraryDialog";
import { useMergedOwnerLibrary } from "./useMergedOwnerLibrary";
import "./ExportImportMenu.css";

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === "function") {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === "string" ? reader.result : "");
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error("Failed to read file"));
    };
    reader.readAsText(file);
  });
}

/**
 * Top-bar File menu: diagram export/import and template-group export/import.
 */
export function ExportImportMenu() {
  const engine = useDiagramEngine();
  const { name: documentName } = useDocumentMeta();
  const { showToast } = useToast();
  const { openDocument } = useOpenDocumentSet();
  const { documents, refresh, refreshing } = useMergedOwnerLibrary({ autoLoad: false });
  const [open, setOpen] = useState(false);
  const [imageDialogOpen, setImageDialogOpen] = useState(false);
  const [templateGroupDialogOpen, setTemplateGroupDialogOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [hasExportableTemplates, setHasExportableTemplates] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const templateGroupInputRef = useRef<HTMLInputElement>(null);

  const closeMenu = useCallback(() => {
    setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      closeMenu();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [open, closeMenu]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      const catalog = engine.templateCatalog;
      if (catalog === null) {
        if (!cancelled) setHasExportableTemplates(false);
        return;
      }
      const listed = await catalog.list();
      if (!cancelled) setHasExportableTemplates(listed.length > 0);
    })();
    return () => {
      cancelled = true;
    };
  }, [open, engine]);

  const exportJson = (): void => {
    const doc = engine.documentStore.getDocument();
    const serialized = engine.getDocumentSerializer().serialize(doc);
    const json = JSON.stringify(serialized, null, 2);
    downloadFile(json, buildExportFilename(documentName, "drwr.json"), "application/json");
    closeMenu();
  };

  const exportDrawio = (): void => {
    const doc = engine.documentStore.getDocument();
    const serialized = engine.getDocumentSerializer().serialize(doc);
    const xml = exportToDrawio(serialized);
    downloadFile(
      xml,
      buildExportFilename(documentName, "drawio"),
      "application/vnd.jgraph.mxfile",
    );
    closeMenu();
  };

  const openImageDialog = (): void => {
    closeMenu();
    setImageDialogOpen(true);
  };

  const openTemplateGroupDialog = (): void => {
    closeMenu();
    setTemplateGroupDialogOpen(true);
  };

  const openLibraryDialog = (): void => {
    closeMenu();
    void (async () => {
      await refresh();
      setLibraryOpen(true);
    })();
  };

  const handleImportChange = async (event: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;

    try {
      const text = await readFileText(file);
      await engine.importDocument(text);
      const id = engine.documentStore.getDocument().id;
      openDocument(id);
      writeLastDocumentId(id);
      await pluginHooks.onDocumentActivated();
    } catch (error: unknown) {
      showToast(importErrorMessage(error));
    } finally {
      closeMenu();
    }
  };

  const handleTemplateGroupImportChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file === undefined) return;

    const catalog = engine.templateCatalog;
    if (catalog === null) {
      showToast("Template catalog is not available");
      closeMenu();
      return;
    }

    try {
      const text = await readFileText(file);
      let raw: unknown;
      try {
        raw = JSON.parse(text) as unknown;
      } catch {
        showToast("Could not read template group file");
        return;
      }
      const decoded = decodeCustomGroupExport(raw);
      if (!decoded.ok) {
        showToast(decoded.reason);
        return;
      }
      await importCustomGroupExport(catalog, decoded.envelope);
      engine.eventBus.emit("templateCatalog:changed", {});
      showToast(`Imported group “${decoded.envelope.group.name}”`);
    } catch (error: unknown) {
      showToast(
        error instanceof Error ? error.message : "Could not import template group",
      );
    } finally {
      closeMenu();
    }
  };

  const openImportPicker = (): void => {
    fileInputRef.current?.click();
    closeMenu();
  };

  const openTemplateGroupImportPicker = (): void => {
    templateGroupInputRef.current?.click();
    closeMenu();
  };

  return (
    <div className="export-import-menu" ref={menuRef}>
      <button
        type="button"
        className="export-import-menu__trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((value) => !value)}
      >
        File
      </button>
      {open ? (
        <div className="export-import-menu__dropdown" role="menu" aria-label="Export and import">
          <button
            type="button"
            role="menuitem"
            className="context-menu__item"
            onClick={openLibraryDialog}
          >
            Browse library…
          </button>
          <div className="context-menu__separator" role="separator" />
          <button type="button" role="menuitem" className="context-menu__item" onClick={exportJson}>
            Export JSON
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu__item"
            data-testid="export-drawio"
            onClick={exportDrawio}
          >
            Export draw.io
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu__item"
            onClick={openImageDialog}
          >
            Export Image…
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu__item"
            data-testid="export-template-group"
            disabled={!hasExportableTemplates}
            title={
              hasExportableTemplates
                ? undefined
                : "Save a template first"
            }
            onClick={openTemplateGroupDialog}
          >
            Export Template Group…
          </button>
          <div className="context-menu__separator" role="separator" />
          <button type="button" role="menuitem" className="context-menu__item" onClick={openImportPicker}>
            Import JSON…
          </button>
          <button
            type="button"
            role="menuitem"
            className="context-menu__item"
            data-testid="import-template-group"
            onClick={openTemplateGroupImportPicker}
          >
            Import Template Group…
          </button>
        </div>
      ) : null}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="export-import-menu__file-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void handleImportChange(event)}
      />
      <input
        ref={templateGroupInputRef}
        type="file"
        accept=".json,.drwr-template-group.json,application/json"
        className="export-import-menu__file-input"
        data-testid="template-group-import-input"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => void handleTemplateGroupImportChange(event)}
      />
      {imageDialogOpen ? (
        <ExportImageDialog
          engine={engine}
          documentName={documentName}
          onClose={() => setImageDialogOpen(false)}
        />
      ) : null}
      {templateGroupDialogOpen ? (
        <ExportTemplateGroupDialog
          engine={engine}
          onClose={() => setTemplateGroupDialogOpen(false)}
        />
      ) : null}
      {libraryOpen ? (
        <DiagramLibraryDialog
          documents={documents}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          onClose={() => setLibraryOpen(false)}
        />
      ) : null}
    </div>
  );
}
