import type { FileMenuContribution } from "@drwr/core";

import { EXPORT_IMAGE_OVERLAY_ID } from "./plugin";

export const EXPORT_IMAGE_FILE_MENU_ID = "plugin-export-image.file-menu";

export function registerExportImageFileMenu(
  register: (contribution: FileMenuContribution) => void,
): void {
  register({
    id: EXPORT_IMAGE_FILE_MENU_ID,
    section: "export",
    order: 30,
    resolve(ctx) {
      return [
        {
          kind: "action",
          id: "export-image",
          label: "Export Image…",
          run: () => {
            ctx.closeMenu();
            ctx.openOverlay(EXPORT_IMAGE_OVERLAY_ID);
          },
        },
      ];
    },
  });
}