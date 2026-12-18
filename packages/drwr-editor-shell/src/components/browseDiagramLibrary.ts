/**
 * Browse / filter the full Diagram_Library (no result cap; empty query shows all).
 */

import type { DocumentMeta } from "@drwr/core";

import { documentMatchesQuery } from "./filterDiagramSearchResults";

/** Sort by name; optionally filter by name / description / tags. */
export function browseDiagramLibrary(
  documents: readonly DocumentMeta[],
  query: string,
): readonly DocumentMeta[] {
  const sorted = [...documents].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
  const trimmed = query.trim();
  if (trimmed.length === 0) return sorted;
  const needle = trimmed.toLowerCase();
  return sorted.filter((doc) => documentMatchesQuery(doc, needle));
}
