/**
 * Parse and validate a Selection_Clipboard_Payload from clipboard JSON.
 * Never throws — invalid input yields `null`.
 */

import {
  SELECTION_CLIPBOARD_VERSION,
  type SelectionClipboardPayload,
} from "./types";

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parse clipboard JSON into a v1 Selection_Clipboard_Payload, or `null` on
 * any parse/validation failure.
 */
export function parseSelectionClipboardPayload(
  raw: string,
): SelectionClipboardPayload | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return null;
  }

  if (!isObject(parsed)) {
    return null;
  }

  if (parsed.version !== SELECTION_CLIPBOARD_VERSION) {
    return null;
  }

  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.connectors)) {
    return null;
  }

  for (const entry of parsed.nodes) {
    if (!isObject(entry) || !isObject(entry.node)) {
      return null;
    }
  }

  for (const connector of parsed.connectors) {
    if (!isObject(connector)) {
      return null;
    }
  }

  return parsed as unknown as SelectionClipboardPayload;
}
