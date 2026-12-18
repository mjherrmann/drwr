import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  readPublicPackagePaths,
  validatePublicPackageManifest,
  validatePublicPackageNpmIgnore,
} from "./public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

describe("public package manifests", () => {
  it("every PUBLIC_PACKAGES.txt entry passes consumption validation", () => {
    const errors = [];
    for (const rel of readPublicPackagePaths()) {
      const dir = join(repoRoot, rel);
      const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
      errors.push(...validatePublicPackageManifest(dir, pkg));
      errors.push(...validatePublicPackageNpmIgnore(dir, pkg));
    }
    assert.equal(errors.join("\n"), "", errors.join("\n"));
  });

  it("PUBLIC_PACKAGES.txt lists every consumable package directory", () => {
    const listed = new Set(readPublicPackagePaths());
    assert.ok(listed.has("packages/drwr-core"));
    assert.ok(listed.has("packages/doc-engine"));
    assert.equal(listed.size, 21);
  });
});