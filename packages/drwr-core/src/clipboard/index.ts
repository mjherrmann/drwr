/**
 * Selection clipboard: MIME payload types, serialize/parse, and paste command.
 */

export {
  DIAGRAM_CLIPBOARD_MIME,
  DIAGRAM_CLIPBOARD_TEXT_FALLBACK,
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardNodeEntry,
  type SelectionClipboardPayload,
} from "./types";
export { buildSelectionClipboardPayload } from "./serializeSelectionClipboard";
export { parseSelectionClipboardPayload } from "./deserializeSelectionClipboard";
export {
  PasteSelectionCommand,
  createPasteSelectionCommand,
  pasteSelectionConnectorIds,
  pasteSelectionNodeIds,
} from "./createPasteSelectionCommand";
