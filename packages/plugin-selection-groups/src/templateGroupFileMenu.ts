import {
  decodeCustomGroupExport,
  importCustomGroupExport,
  type FileMenuContribution,
} from "@drwr/core";

import { EXPORT_TEMPLATE_GROUP_OVERLAY_ID } from "./templateGroupOverlays";

export const TEMPLATE_GROUP_FILE_MENU_ID = "plugin-selection-groups.template-group-file-menu";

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

export function registerTemplateGroupFileMenu(
  register: (contribution: FileMenuContribution) => void,
): void {
  register({
    id: TEMPLATE_GROUP_FILE_MENU_ID,
    section: "export",
    order: 40,
    resolve(ctx) {
      return [
        {
          kind: "action",
          id: "export-template-group",
          label: "Export Template Group…",
          testId: "export-template-group",
          disabled: !ctx.hasExportableTemplates,
          ...(ctx.hasExportableTemplates
            ? {}
            : { title: "Save a template first" }),
          run: () => {
            ctx.closeMenu();
            ctx.openOverlay(EXPORT_TEMPLATE_GROUP_OVERLAY_ID);
          },
        },
      ];
    },
  });

  register({
    id: `${TEMPLATE_GROUP_FILE_MENU_ID}.import`,
    section: "import",
    order: 20,
    resolve(ctx) {
      return [
        {
          kind: "fileImport",
          id: "import-template-group",
          label: "Import Template Group…",
          testId: "import-template-group",
          accept: ".json,.drwr-template-group.json,application/json",
          async onFile(file: File) {
            const catalog = ctx.engine.templateCatalog;
            if (catalog === null) {
              ctx.showToast("Template catalog is not available");
              ctx.closeMenu();
              return;
            }
            try {
              const text = await readFileText(file);
              let raw: unknown;
              try {
                raw = JSON.parse(text) as unknown;
              } catch {
                ctx.showToast("Could not read template group file");
                return;
              }
              const decoded = decodeCustomGroupExport(raw);
              if (!decoded.ok) {
                ctx.showToast(decoded.reason);
                return;
              }
              await importCustomGroupExport(catalog, decoded.envelope);
              ctx.engine.eventBus.emit("templateCatalog:changed", {});
              ctx.showToast(`Imported group “${decoded.envelope.group.name}”`);
            } catch (error: unknown) {
              ctx.showToast(
                error instanceof Error ? error.message : "Could not import template group",
              );
            } finally {
              ctx.closeMenu();
            }
          },
        },
      ];
    },
  });
}