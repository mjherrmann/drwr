import type { DiagramPlugin } from "@drwr/core";

import { ExportImageOverlay } from "./ExportImageOverlay";
import { registerExportImageFileMenu } from "./fileMenu";

export const EXPORT_IMAGE_PLUGIN_ID = "plugin-export-image";

export const EXPORT_IMAGE_OVERLAY_ID = "plugin-export-image.dialog";

export const exportImagePlugin: DiagramPlugin = {
  id: EXPORT_IMAGE_PLUGIN_ID,
  install(ctx): void {
    registerExportImageFileMenu((contribution) => {
      ctx.fileMenuRegistry.register(contribution);
    });
    ctx.uiRegistry.register({
      id: EXPORT_IMAGE_OVERLAY_ID,
      slot: "fileMenu.overlay",
      order: 0,
      component: ExportImageOverlay,
    });
  },
};