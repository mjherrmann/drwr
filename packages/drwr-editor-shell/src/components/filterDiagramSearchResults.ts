/**
 * Filter Diagram_Library metadata for Diagram_Search (case-insensitive substring).
 */

import type { DocumentMeta } from "@drwr/core";

export const SEARCH_RESULT_CAP = 15;

export interface FilterDiagramSearchOptions {
  readonly limit?: number;
}

/** Match name, description, or any tag; return at most `limit` results (default 15). */
export function filterDiagramSearchResults(
  documents: readonly DocumentMeta[],
  query: string,
  options: FilterDiagramSearchOptions = {},
): readonly DocumentMeta[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) return [];

  const limit = options.limit ?? SEARCH_RESULT_CAP;
  const needle = trimmed.toLowerCase();
  const matches: DocumentMeta[] = [];

  for (const doc of documents) {
    if (matches.length >= limit) break;
    if (documentMatchesQuery(doc, needle)) {
      matches.push(doc);
    }
  }

  return matches;
}

export function documentMatchesQuery(doc: DocumentMeta, needle: string): boolean {
  if (doc.name.toLowerCase().includes(needle)) return true;
  if (doc.description !== undefined && doc.description.toLowerCase().includes(needle)) {
    return true;
  }
  if (doc.tags !== undefined) {
    for (const tag of doc.tags) {
      if (tag.toLowerCase().includes(needle)) return true;
    }
  }
  return false;
}
