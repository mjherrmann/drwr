/**
 * Public SDK monorepo: workspace packages must not depend on private product packages
 * (hosted in int-drwr / Private_Product_Monorepo).
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

/** @see specs/public-private-monorepo-split/requirements.md Requirement 2 */
const PRIVATE_PRODUCT_PACKAGES = new Set([
  "@drwr/app",
  "@drwr/auth",
  "@drwr/collab",
  "@drwr/diagram-skills",
]);

const packagesDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

type PackageJson = {
  readonly name?: string;
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
  readonly optionalDependencies?: Record<string, string>;
  readonly peerDependencies?: Record<string, string>;
};

function dependencySections(pkg: PackageJson): ReadonlyArray<Record<string, string>> {
  return [
    pkg.dependencies ?? {},
    pkg.devDependencies ?? {},
    pkg.optionalDependencies ?? {},
    pkg.peerDependencies ?? {},
  ];
}

describe("public SDK monorepo boundary", () => {
  it("no workspace package.json depends on private product @drwr/* packages", () => {
    const packageDirs = readdirSync(packagesDir, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory(),
    );

    for (const entry of packageDirs) {
      const pkgPath = path.join(packagesDir, entry.name, "package.json");
      let pkg: PackageJson;
      try {
        pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as PackageJson;
      } catch {
        continue;
      }

      for (const section of dependencySections(pkg)) {
        for (const depName of Object.keys(section)) {
          expect(
            PRIVATE_PRODUCT_PACKAGES.has(depName),
            `${pkg.name ?? entry.name} must not depend on private product package ${depName}`,
          ).toBe(false);
        }
      }
    }
  });

  it("no workspace package.json pins a git dependency on int-drwr", () => {
    const intDrwrGit = /int-drwr/i;
    const packageDirs = readdirSync(packagesDir, { withFileTypes: true }).filter((entry) =>
      entry.isDirectory(),
    );

    for (const entry of packageDirs) {
      const pkgPath = path.join(packagesDir, entry.name, "package.json");
      let raw: string;
      try {
        raw = readFileSync(pkgPath, "utf8");
      } catch {
        continue;
      }
      expect(
        intDrwrGit.test(raw),
        `${entry.name}/package.json must not reference int-drwr git paths`,
      ).toBe(false);
    }
  });
});