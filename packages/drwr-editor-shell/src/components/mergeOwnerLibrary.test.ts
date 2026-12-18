import { describe, expect, it } from "vitest";

import { asDocumentId } from "@drwr/core";

import { mergeOwnerLibrary } from "./mergeOwnerLibrary";

describe("mergeOwnerLibrary", () => {
  it("unions remote and local; local wins on the same id", () => {
    const merged = mergeOwnerLibrary(
      [
        {
          id: asDocumentId("a"),
          name: "Local A",
          description: "from idb",
        },
      ],
      [
        { id: asDocumentId("a"), name: "Remote A" },
        { id: asDocumentId("b"), name: "Remote B" },
      ],
    );
    expect(merged).toEqual([
      {
        id: asDocumentId("a"),
        name: "Local A",
        description: "from idb",
      },
      { id: asDocumentId("b"), name: "Remote B" },
    ]);
  });
});
