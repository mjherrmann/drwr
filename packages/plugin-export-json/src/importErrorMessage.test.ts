import { UnknownTypeError } from "@drwr/core";
import { describe, expect, it } from "vitest";

import { importErrorMessage } from "./importErrorMessage";

describe("importErrorMessage", () => {
  it("maps known error types", () => {
    expect(importErrorMessage(new SyntaxError("bad")).length).toBeGreaterThan(0);
    expect(importErrorMessage(new UnknownTypeError("weird"))).toMatch(/Unsupported/i);
  });
});