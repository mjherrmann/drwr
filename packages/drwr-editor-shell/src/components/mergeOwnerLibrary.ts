/**
 * Merge local IndexedDB library entries with remote owner index rows.
 * Local wins on id collision (has description/tags when present).
 */

import type { DocumentMeta } from "@drwr/core";

export function mergeOwnerLibrary(
  local: readonly DocumentMeta[],
  remote: readonly DocumentMeta[],
): readonly DocumentMeta[] {
  const byId = new Map<string, DocumentMeta>();
  for (const entry of remote) {
    byId.set(String(entry.id), entry);
  }
  for (const entry of local) {
    byId.set(String(entry.id), entry);
  }
  return [...byId.values()];
}
