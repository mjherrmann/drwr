import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  CONSUMING_README_MARKER,
  syncConsumingReadmes,
} from "./sync-consuming-readmes.mjs";
import { readPublicPackagePaths } from "./public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("sync-consuming-readmes", () => {
  it("every public package README matches docs/CONSUMING.md", () => {
    const errors = syncConsumingReadmes({ write: false });
    assert.equal(errors.join("\n"), "", errors.join("\n"));
  });

  it("npm README marker is present on editor-shell", () => {
    const text = readFileSync(
      join(repoRoot, "packages/drwr-editor-shell/README.md"),
      "utf8",
    );
    assert.ok(text.includes(CONSUMING_README_MARKER));
    assert.ok(text.includes("initWasmDocEngine"));
  });

  it("covers every PUBLIC_PACKAGES.txt entry", () => {
    const listed = readPublicPackagePaths();
    for (const rel of listed) {
      const readme = join(repoRoot, rel, "README.md");
      assert.ok(
        readFileSync(readme, "utf8").includes(CONSUMING_README_MARKER),
        `missing consuming guide in ${rel}/README.md`,
      );
    }
  });
});