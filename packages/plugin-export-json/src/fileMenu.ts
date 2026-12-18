import type { FileMenuContribution, FileMenuHostContext } from "@drwr/core";

import { importErrorMessage } from "./importErrorMessage";

export const EXPORT_JSON_FILE_MENU_ID = "plugin-export-json.file-menu";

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

export function registerExportJsonFileMenu(
  register: (contribution: FileMenuContribution) => void,
): void {
  register({
    id: EXPORT_JSON_FILE_MENU_ID,
    section: "export",
    order: 10,
    separatorBefore: true,
    resolve(ctx: FileMenuHostContext) {
      return [
        {
          kind: "action",
          id: "export-json",
          label: "Export JSON",
          run: () => {
            const doc = ctx.engine.documentStore.getDocument();
            const serialized = ctx.engine.getDocumentSerializer().serialize(doc);
            const json = JSON.stringify(serialized, null, 2);
            const filename = ctx.buildExportFilename(ctx.documentName, "drwr.json");
            ctx.downloadText(json, filename, "application/json");
            ctx.closeMenu();
          },
        },
      ];
    },
  });

  register({
    id: `${EXPORT_JSON_FILE_MENU_ID}.import`,
    section: "import",
    order: 10,
    separatorBefore: true,
    resolve(ctx: FileMenuHostContext) {
      return [
        {
          kind: "fileImport",
          id: "import-json",
          label: "Import JSON…",
          accept: ".json,application/json",
          async onFile(file: File) {
            try {
              const text = await readFileText(file);
              await ctx.engine.importDocument(text);
              await ctx.afterDiagramImport();
            } catch (error: unknown) {
              ctx.showToast(importErrorMessage(error));
            } finally {
              ctx.closeMenu();
            }
          },
        },
      ];
    },
  });
}