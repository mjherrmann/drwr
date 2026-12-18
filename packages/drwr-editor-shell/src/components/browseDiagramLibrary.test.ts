import { describe, expect, it } from "vitest";

import { asDocumentId, type DocumentMeta } from "@drwr/core";

import { browseDiagramLibrary } from "./browseDiagramLibrary";

function meta(
  id: string,
  name: string,
  extra?: { description?: string; tags?: readonly string[] },
): DocumentMeta {
  return { id: asDocumentId(id), name, ...extra };
}

describe("browseDiagramLibrary", () => {
  const docs: readonly DocumentMeta[] = [
    meta("2", "Zebra"),
    meta("1", "Alpha", { description: "first" }),
    meta("3", "Beta", { tags: ["infra"] }),
  ];

  it("returns all documents sorted by name when query is empty", () => {
    expect(browseDiagramLibrary(docs, "").map((d) => d.name)).toEqual([
      "Alpha",
      "Beta",
      "Zebra",
    ]);
  });

  it("filters without a result cap", () => {
    const many = Array.from({ length: 20 }, (_, i) => meta(`id-${i}`, `Doc ${i} match`));
    expect(browseDiagramLibrary(many, "match")).toHaveLength(20);
  });

  it("matches tags and description", () => {
    expect(browseDiagramLibrary(docs, "infra").map((d) => d.name)).toEqual(["Beta"]);
    expect(browseDiagramLibrary(docs, "first").map((d) => d.name)).toEqual(["Alpha"]);
  });
});
