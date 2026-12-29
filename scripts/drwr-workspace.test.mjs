import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  affectedPackageNames,
  buildReverseDependencyMap,
  expandTransitiveDependents,
  seedsFromChangedFiles,
  shouldUseIncrementalScope,
  topologicalOrder,
} from "./drwr-workspace.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const graphPackages = [
  { name: "@drwr/doc-engine", dir: join(repoRoot, "packages/doc-engine"), pkg: {} },
  { name: "@drwr/types", dir: join(repoRoot, "packages/drwr-types"), pkg: {} },
  {
    name: "@drwr/core",
    dir: join(repoRoot, "packages/drwr-core"),
    pkg: {
      dependencies: { "@drwr/types": "*", "@drwr/doc-engine": "*" },
    },
  },
  {
    name: "@drwr/plugin-shapes-basic",
    dir: join(repoRoot, "packages/plugin-shapes-basic"),
    pkg: { dependencies: { "@drwr/core": "*" } },
  },
  {
    name: "@drwr/embed",
    dir: join(repoRoot, "packages/drwr-embed"),
    pkg: {
      dependencies: { "@drwr/core": "*", "@drwr/plugin-shapes-basic": "*" },
    },
  },
  {
    name: "@drwr/remark-drwr",
    dir: join(repoRoot, "packages/remark-drwr"),
    pkg: { dependencies: { "@drwr/embed": "*" } },
  },
];

describe("workspace topological order", () => {
  it("orders dependencies before dependents", () => {
    const order = topologicalOrder(graphPackages).map((p) => p.name);
    const idx = (n) => order.indexOf(n);
    assert.ok(idx("@drwr/core") < idx("@drwr/embed"));
    assert.ok(idx("@drwr/embed") < idx("@drwr/remark-drwr"));
    assert.ok(idx("@drwr/doc-engine") < idx("@drwr/core"));
  });

  it("includes transitive deps for a target package", () => {
    const order = topologicalOrder(graphPackages, ["@drwr/remark-drwr"]).map((p) => p.name);
    assert.deepEqual(order, [
      "@drwr/doc-engine",
      "@drwr/types",
      "@drwr/core",
      "@drwr/plugin-shapes-basic",
      "@drwr/embed",
      "@drwr/remark-drwr",
    ]);
  });
});

describe("incremental scope defaults", () => {
  it("uses affected scope for build by default", () => {
    assert.equal(shouldUseIncrementalScope("build", {}), true);
  });

  it("opts out with --full", () => {
    assert.equal(shouldUseIncrementalScope("build", { full: true }), false);
  });

  it("does not apply affected filtering to explicit package targets", () => {
    assert.equal(
      shouldUseIncrementalScope("build", { packageArgs: ["@drwr/core"] }),
      false,
    );
  });

  it("can combine explicit packages with --affected", () => {
    assert.equal(
      shouldUseIncrementalScope("build", { packageArgs: ["@drwr/core"], affected: true }),
      true,
    );
  });
});

describe("affected workspaces", () => {
  const depsOf = new Map([
    ["@drwr/doc-engine", []],
    ["@drwr/types", []],
    ["@drwr/core", ["@drwr/types", "@drwr/doc-engine"]],
    ["@drwr/plugin-shapes-basic", ["@drwr/core"]],
    ["@drwr/embed", ["@drwr/core", "@drwr/plugin-shapes-basic"]],
    ["@drwr/remark-drwr", ["@drwr/embed"]],
  ]);
  const reverse = buildReverseDependencyMap(depsOf);

  it("expands transitive dependents", () => {
    const expanded = expandTransitiveDependents(["@drwr/core"], reverse).sort();
    assert.deepEqual(expanded, [
      "@drwr/core",
      "@drwr/embed",
      "@drwr/plugin-shapes-basic",
      "@drwr/remark-drwr",
    ]);
  });

  it("maps changed files to package seeds", () => {
    const packages = graphPackages;
    const { seeds, affectsAll } = seedsFromChangedFiles(packages, [
      "packages/drwr-core/src/engine/foo.ts",
    ]);
    assert.equal(affectsAll, false);
    assert.deepEqual(seeds, ["@drwr/core"]);
  });

  it("treats root toolchain files as affecting all packages", () => {
    const { affectsAll } = seedsFromChangedFiles(graphPackages, ["tsconfig.base.json"]);
    assert.equal(affectsAll, true);
  });

  it("publish scope ignores global-only changes (e.g. lockfile)", () => {
    const lock = seedsFromChangedFiles(graphPackages, ["package-lock.json"], {
      ignoreGlobalAffectsAll: true,
    });
    assert.equal(lock.affectsAll, false);
    assert.deepEqual(lock.seeds, []);
    const ci = seedsFromChangedFiles(graphPackages, [".github/workflows/ci.yml"], {
      ignoreGlobalAffectsAll: true,
    });
    assert.deepEqual(ci.seeds, []);
  });

  it("affectedPackageNames includes dependents of changed packages", () => {
    const info = seedsFromChangedFiles(graphPackages, ["packages/drwr-core/src/x.ts"]);
    assert.deepEqual(info.seeds, ["@drwr/core"]);
    const names = expandTransitiveDependents(info.seeds, reverse).sort();
    assert.ok(names.includes("@drwr/embed"));
    assert.ok(names.includes("@drwr/remark-drwr"));
  });
});

describe("affectedPackageNames git integration", () => {
  it("returns a structured result against HEAD", () => {
    const info = affectedPackageNames(graphPackages, "HEAD~1");
    assert.ok(Array.isArray(info.changedFiles));
    assert.ok(typeof info.affectsAll === "boolean");
  });
});