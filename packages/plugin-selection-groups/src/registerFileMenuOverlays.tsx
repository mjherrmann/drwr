import type { PluginHost } from "@drwr/core";

import { ExportTemplateGroupOverlay } from "./ExportTemplateGroupOverlay";
import { EXPORT_TEMPLATE_GROUP_OVERLAY_ID } from "./templateGroupOverlays";

/** Register File menu overlays for template-group export (shell / SPA only). */
export function registerSelectionGroupsFileMenuOverlays(host: PluginHost): void {
  host.uiRegistry.register({
    id: EXPORT_TEMPLATE_GROUP_OVERLAY_ID,
    slot: "fileMenu.overlay",
    order: 10,
    component: ExportTemplateGroupOverlay,
  });
}