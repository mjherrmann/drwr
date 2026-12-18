import { useFileMenuShellBridge } from "@drwr/react";

import { ExportTemplateGroupDialog } from "./ExportTemplateGroupDialog";
import { EXPORT_TEMPLATE_GROUP_OVERLAY_ID } from "./templateGroupOverlays";

export function ExportTemplateGroupOverlay(): React.ReactElement | null {
  const { activeOverlayId } = useFileMenuShellBridge();
  if (activeOverlayId !== EXPORT_TEMPLATE_GROUP_OVERLAY_ID) {
    return null;
  }
  return <ExportTemplateGroupDialog />;
}