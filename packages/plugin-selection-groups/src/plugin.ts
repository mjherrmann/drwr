import type { DiagramPlugin } from "@drwr/core";

import { registerGroupSelectionTools } from "./selectionTools";
import { registerTemplateGroupFileMenu } from "./templateGroupFileMenu";

export const SELECTION_GROUPS_PLUGIN_ID = "plugin-selection-groups";

/** Registers group-tools Selection_Tool metadata (not align/distribute). */
export const selectionGroupsPlugin: DiagramPlugin = {
  id: SELECTION_GROUPS_PLUGIN_ID,
  install(ctx): void {
    registerGroupSelectionTools(ctx);
    registerTemplateGroupFileMenu((contribution) => {
      ctx.fileMenuRegistry.register(contribution);
    });
  },
};
