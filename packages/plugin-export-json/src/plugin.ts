import type { DiagramPlugin } from "@drwr/core";

import { registerExportJsonFileMenu } from "./fileMenu";

export const EXPORT_JSON_PLUGIN_ID = "plugin-export-json";

export const exportJsonPlugin: DiagramPlugin = {
  id: EXPORT_JSON_PLUGIN_ID,
  install(ctx): void {
    registerExportJsonFileMenu((contribution) => {
      ctx.fileMenuRegistry.register(contribution);
    });
  },
};