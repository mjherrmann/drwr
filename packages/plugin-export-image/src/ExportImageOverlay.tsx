import { useFileMenuShellBridge } from "@drwr/react";

import { ExportImageDialog } from "./ExportImageDialog";
import { EXPORT_IMAGE_OVERLAY_ID } from "./plugin";

export function ExportImageOverlay(): React.ReactElement | null {
  const { activeOverlayId } = useFileMenuShellBridge();
  if (activeOverlayId !== EXPORT_IMAGE_OVERLAY_ID) {
    return null;
  }
  return <ExportImageDialog />;
}