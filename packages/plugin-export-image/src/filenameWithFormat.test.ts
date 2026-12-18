import { describe, expect, it } from "vitest";

import { filenameWithFormat } from "./filenameWithFormat";

describe("filenameWithFormat", () => {
  it("replaces the trailing image extension when switching format", () => {
    expect(filenameWithFormat("Flow chart.png", "svg")).toBe("Flow chart.svg");
  });
});