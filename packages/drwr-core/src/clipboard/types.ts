/**
 * Selection clipboard MIME constants and versioned payload schema.
 */

import type { ConnectorRecord, NodeRecord } from "../types";

/** Custom clipboard MIME for diagram selection JSON. */
export const DIAGRAM_CLIPBOARD_MIME = "application/x-drwr-selection+json" as const;

/**
 * Opaque `text/plain` companion written alongside the MIME payload so external
 * apps do not receive a document dump that could trigger code-block paste.
 */
export const DIAGRAM_CLIPBOARD_TEXT_FALLBACK = "drwr-selection" as const;

/** Current Selection_Clipboard_Payload schema version. */
export const SELECTION_CLIPBOARD_VERSION = 1 as const;

/** One selected node plus its Node_Json_Adapter serialize output. */
export interface SelectionClipboardNodeEntry {
  readonly node: NodeRecord;
  /** Adapter serialize() output; rebound on paste via deserialize(cloneId). */
  readonly adapterPayload: unknown;
}

/** Versioned clipboard envelope for copy / cut / paste selection. */
export interface SelectionClipboardPayload {
  readonly version: typeof SELECTION_CLIPBOARD_VERSION;
  readonly nodes: readonly SelectionClipboardNodeEntry[];
  readonly connectors: readonly ConnectorRecord[];
}
