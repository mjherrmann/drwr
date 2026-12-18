import { describe, expect, it } from "vitest";

import { asDocumentId, type DocumentMeta } from "@drwr/core";

import {
  SEARCH_RESULT_CAP,
  filterDiagramSearchResults,
} from "./filterDiagramSearchResults";

function meta(
  id: string,
  name: string,
  extra?: { description?: string; tags?: readonly string[] },
): DocumentMeta {
  return {
    id: asDocumentId(id),
    name,
    ...extra,
  };
}

describe("filterDiagramSearchResults", () => {
  const docs: readonly DocumentMeta[] = [
    meta("1", "Alpha Flow"),
    meta("2", "Beta", { description: "Payment webhook" }),
    meta("3", "Gamma", { tags: ["infra", "AWS"] }),
    meta("4", "Delta"),
  ];

  it("returns empty for empty query", () => {
    expect(filterDiagramSearchResults(docs, "  ")).toEqual([]);
  });

  it("matches name case-insensitively", () => {
    expect(filterDiagramSearchResults(docs, "alpha")).toEqual([docs[0]]);
  });

  it("matches description", () => {
    expect(filterDiagramSearchResults(docs, "webhook")).toEqual([docs[1]]);
  });

  it("matches tags", () => {
    expect(filterDiagramSearchResults(docs, "aws")).toEqual([docs[2]]);
  });

  it("caps results at SEARCH_RESULT_CAP", () => {
    const many = Array.from({ length: 20 }, (_, i) => meta(`id-${i}`, `Doc ${i} match`));
    const results = filterDiagramSearchResults(many, "match");
    expect(results).toHaveLength(SEARCH_RESULT_CAP);
  });
});
