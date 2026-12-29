import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  bumpPatchVersion,
  pinInternalDrwrRangesForPublish,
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

  it("pins internal @drwr ranges for publish tarballs", () => {
    const versions = new Map([
      ["@drwr/types", "0.2.0"],
      ["@drwr/core", "0.5.1"],
    ]);
    const pkg = {
      name: "@drwr/plugin-shapes-basic",
      peerDependencies: { "@drwr/core": "^0.0.0" },
      devDependencies: { "@drwr/core": "*" },
    };
    pinInternalDrwrRangesForPublish(pkg, versions);
    assert.equal(pkg.peerDependencies["@drwr/core"], "^0.5.1");
    assert.equal(pkg.devDependencies["@drwr/core"], "*");
  });

  it("bumps patch versions", () => {
    assert.equal(bumpPatchVersion("0.0.0"), "0.0.1");
    assert.equal(bumpPatchVersion("0.1.9"), "0.1.10");
  });
});