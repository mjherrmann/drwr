import type { DiagramPlugin } from "@drwr/core";

import { registerExportDrawioFileMenu } from "./fileMenu";

export const EXPORT_DRAWIO_PLUGIN_ID = "plugin-export-drawio";

/**
 * Draw.io export plugin.
 *
 * Conversion lives in {@link exportToDrawio}; File menu registration wires
 * export into the shell dropdown when this plugin is enabled.
 */
export const exportDrawioPlugin: DiagramPlugin = {
  id: EXPORT_DRAWIO_PLUGIN_ID,
  install(ctx): void {
    registerExportDrawioFileMenu((contribution) => {
      ctx.fileMenuRegistry.register(contribution);
    });
  },
};
