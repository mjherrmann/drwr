import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

import { tryRenderDrwrToSvg } from "@drwr/embed";
import { describe, expect, it } from "vitest";

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../..",
);

describe("drwr vscode preview render", () => {
  it("renders a checked-in spec diagram", () => {
    const jsonPath = path.join(
      repoRoot,
      "specs/core-engine-interfaces.drwr.json",
    );
    const source = readFileSync(jsonPath, "utf-8");
    const result = tryRenderDrwrToSvg(source, { paddingPx: 24 });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.svg).toContain("<svg");
      expect(result.svg).toContain("viewBox");
    }
  });
});