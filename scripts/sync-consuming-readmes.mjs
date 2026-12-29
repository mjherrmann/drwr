/**
 * Sync docs/CONSUMING.md into every public package README.md (npm package page).
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readPublicPackagePaths } from "./public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const CONSUMING_FILE = join(repoRoot, "docs/CONSUMING.md");
const DOC_ENGINE_EXTRA = join(repoRoot, "docs/doc-engine-package.md");
/** Present in every generated npm README. */
export const CONSUMING_README_MARKER = "## Using `@drwr/*` in your application";

/**
 * @param {string} packageDir absolute package root
 * @param {Record<string, unknown>} pkg
 */
export function renderPackageReadme(packageDir, pkg) {
  const name = pkg.name;
  const description =
    typeof pkg.description === "string" && pkg.description.trim().length > 0
      ? pkg.description.trim()
      : "drwr diagram SDK package.";

  const consuming = readFileSync(CONSUMING_FILE, "utf8").trim();
  let body = consuming;

  if (name === "@drwr/doc-engine" && existsSync(DOC_ENGINE_EXTRA)) {
    const extra = readFileSync(DOC_ENGINE_EXTRA, "utf8").trim();
    body = `${consuming}\n\n---\n\n${extra}`;
  }

  return `# ${name}\n\n${description}\n\n${body}\n`;
}

/**
 * @param {{ write?: boolean }} [options]
 * @returns {string[]} validation errors
 */
export function syncConsumingReadmes(options = {}) {
  const errors = [];
  const consuming = existsSync(CONSUMING_FILE)
    ? readFileSync(CONSUMING_FILE, "utf8")
    : "";
  if (!consuming.includes(CONSUMING_README_MARKER)) {
    errors.push(`docs/CONSUMING.md must contain ${CONSUMING_README_MARKER}`);
    return errors;
  }

  for (const rel of readPublicPackagePaths()) {
    const dir = join(repoRoot, rel);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    const name = pkg.name;
    if (typeof name !== "string" || !name.startsWith("@drwr/")) {
      continue;
    }

    const readmePath = join(dir, "README.md");
    const expected = renderPackageReadme(dir, pkg);

    if (options.write) {
      writeFileSync(readmePath, expected, "utf8");
      continue;
    }

    if (!existsSync(readmePath)) {
      errors.push(`${name}: missing README.md (run sync-consuming-readmes.mjs --write)`);
      continue;
    }
    const actual = readFileSync(readmePath, "utf8");
    if (actual !== expected) {
      errors.push(
        `${name}: README.md is out of date (run sync-consuming-readmes.mjs --write)`,
      );
    }
  }

  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write");
  const errors = syncConsumingReadmes({ write });
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.error(write ? "Updated npm README files." : "npm README files OK.");
}