// Format Painter plugin — barrel exports

export { FORMAT_PAINTER_PLUGIN_ID, formatPainterPlugin, getFormatPainterClipboard } from "./plugin";

export type {
  ClipboardSourceKind,
  LabelStyleSnapshot,
  StyleClipboard,
  PasteTargetSet,
} from "./types";

export type { CopySource } from "./copyStyle";
export { copyStyleFrom } from "./copyStyle";

export { pasteStyleTo } from "./pasteStyle";

export { createFormatPainterMenuContribution, type ClipboardHolder } from "./contextMenu";

export { FORMAT_PAINT_DRAG_TOOL_ID, createFormatPaintDragTool } from "./formatPaintDragTool";
