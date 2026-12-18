import type { FileMenuContribution } from "@drwr/core";

import { exportToDrawio } from "./exportToDrawio";

export const EXPORT_DRAWIO_FILE_MENU_ID = "plugin-export-drawio.file-menu";

export function registerExportDrawioFileMenu(
  register: (contribution: FileMenuContribution) => void,
): void {
  register({
    id: EXPORT_DRAWIO_FILE_MENU_ID,
    section: "export",
    order: 20,
    resolve(ctx) {
      return [
        {
          kind: "action",
          id: "export-drawio",
          label: "Export draw.io",
          testId: "export-drawio",
          run: () => {
            const doc = ctx.engine.documentStore.getDocument();
            const serialized = ctx.engine.getDocumentSerializer().serialize(doc);
            const xml = exportToDrawio(serialized);
            const filename = ctx.buildExportFilename(ctx.documentName, "drawio");
            ctx.downloadText(xml, filename, "application/vnd.jgraph.mxfile");
            ctx.closeMenu();
          },
        },
      ];
    },
  });
}