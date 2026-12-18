import type { DiagramPlugin } from "@drwr/core";

import { registerAlignSelectionTools } from "./selectionTools";

export const SELECTION_ALIGN_PLUGIN_ID = "plugin-selection-align";

/** Registers align-distribute Selection_Tool metadata; geometry stays in @drwr/core. */
export const selectionAlignPlugin: DiagramPlugin = {
  id: SELECTION_ALIGN_PLUGIN_ID,
  install(ctx): void {
    registerAlignSelectionTools(ctx);
  },
};