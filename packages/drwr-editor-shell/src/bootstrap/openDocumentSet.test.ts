// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { asDocumentId } from "@drwr/core";

import {
  clearOpenDocumentIds,
  dedupeDocumentIds,
  readOpenDocumentIds,
  writeOpenDocumentIds,
  writeRawOpenDocumentIds,
} from "./openDocumentSet";

beforeEach(() => {
  clearOpenDocumentIds();
});

afterEach(() => {
  clearOpenDocumentIds();
});

describe("openDocumentSet", () => {
  it("writes and reads open document ids", () => {
    const ids = [asDocumentId("a"), asDocumentId("b")];
    writeOpenDocumentIds(ids);
    expect(readOpenDocumentIds()).toEqual(ids);
  });

  it("returns empty for corrupt JSON", () => {
    writeRawOpenDocumentIds("{not-json");
    expect(readOpenDocumentIds()).toEqual([]);
  });

  it("returns empty for non-array JSON", () => {
    writeRawOpenDocumentIds(JSON.stringify({ id: "x" }));
    expect(readOpenDocumentIds()).toEqual([]);
  });

  it("clears the pointer", () => {
    writeOpenDocumentIds([asDocumentId("a")]);
    clearOpenDocumentIds();
    expect(readOpenDocumentIds()).toEqual([]);
  });

  it("dedupes duplicate ids on write/read", () => {
    const a = asDocumentId("a");
    const b = asDocumentId("b");
    writeOpenDocumentIds([a, b, a]);
    expect(readOpenDocumentIds()).toEqual([a, b]);
    expect(dedupeDocumentIds([a, a, b, a])).toEqual([a, b]);
  });
});
