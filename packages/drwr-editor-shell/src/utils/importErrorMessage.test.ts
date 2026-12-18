import { UnknownTypeError } from "@drwr/core";
import { describe, expect, it } from "vitest";

import { importErrorMessage, saveErrorMessage } from "./importErrorMessage";

describe("importErrorMessage", () => {
  it("maps syntax errors to invalid diagram file", () => {
    expect(importErrorMessage(new SyntaxError("Unexpected token"))).toBe("Invalid diagram file");
  });

  it("maps unknown type errors to unsupported content", () => {
    expect(importErrorMessage(new UnknownTypeError("alien"))).toBe("Unsupported diagram content");
  });

  it("maps schema version errors", () => {
    expect(importErrorMessage(new Error("unsupported schema version 99"))).toBe(
      "Unsupported diagram file version",
    );
  });
});

describe("saveErrorMessage", () => {
  it("maps quota errors to storage full", () => {
    expect(
      saveErrorMessage(new DOMException("Quota exceeded", "QuotaExceededError")),
    ).toBe("Storage full — free browser space and try again");
  });

  it("maps generic errors to failed save", () => {
    expect(saveErrorMessage(new Error("disk full"))).toBe("Failed to save diagram");
  });
});
