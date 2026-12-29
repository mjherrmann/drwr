/**
 * Conventions for @drwr/* packages listed in PUBLIC_PACKAGES.txt (Phase B consumption).
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { syncConsumingReadmes } from "./sync-consuming-readmes.mjs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

export const PUBLIC_PACKAGES_FILE = join(repoRoot, "PUBLIC_PACKAGES.txt");
export const REPOSITORY_BASE_URL = "git+https://github.com/mjherrmann/drwr.git";
/** SPDX text in root LICENSE; npm needs SEE LICENSE IN for non-SPDX ids. */
export const PACKAGE_LICENSE = "SEE LICENSE IN LICENSE";
export const ROOT_LICENSE_FILE = join(repoRoot, "LICENSE");
export const DRWR_VERSION_RANGE = "^1.0.0";
export const BUILD_SCRIPT = "vite build && tsc -p tsconfig.emit.json --emitDeclarationOnly";
export const BUILD_SCRIPT_CORE =
  "node ../../scripts/embed-doc-engine-wasm.mjs && vite build && tsc -p tsconfig.emit.json --emitDeclarationOnly";

const EMIT_TSCONFIG = {
  extends: "./tsconfig.json",
  compilerOptions: {
    outDir: "dist",
    rootDir: "src",
  },
  exclude: [
    "**/*.test.ts",
    "**/*.test.tsx",
    "**/*.spec.ts",
    "**/*.spec.tsx",
    "**/*.smoke.test.ts",
    "**/__tests__/**",
    "**/testUtils.ts",
  ],
};

const EXTRA_DEV_DEPS = {
  "@drwr/plugin-format-painter": ["@drwr/plugin-shapes-basic"],
};

const PLUGIN_PEER_CORE_ONLY = new Set([
  "@drwr/plugin-connectors",
  "@drwr/plugin-export-drawio",
  "@drwr/plugin-export-json",
  "@drwr/plugin-format-painter",
  "@drwr/plugin-persistence-indexeddb",
  "@drwr/plugin-persistence-memory",
  "@drwr/plugin-selection-align",
  "@drwr/plugin-shapes-basic",
  "@drwr/plugin-shapes-content",
  "@drwr/plugin-shapes-frame",
]);

const PLUGIN_PEER_CORE_REACT = new Set([
  "@drwr/plugin-export-image",
  "@drwr/plugin-selection-groups",
]);

const DEV_AND_TEST_IGNORE = `**/__tests__/
**/*.test.ts
**/*.test.tsx
**/*.spec.ts
**/*.spec.tsx
**/*.smoke.test.ts
**/testUtils.ts
`;

const TYPESCRIPT_TOOLING_IGNORE = `tsconfig.json
tsconfig.emit.json
vite.config.ts
vitest.config.ts
`;

/** npm pack exclude rules (backup to package.json "files"). */
export const NPMIGNORE_STANDARD = `# Published tarball is dist/ + README (see package.json "files").
src/
${DEV_AND_TEST_IGNORE}${TYPESCRIPT_TOOLING_IGNORE}`;

export const NPMIGNORE_EDITOR_SHELL = `# Published: dist/, README, src/styles (see exports).
src/*
!src/styles/
${DEV_AND_TEST_IGNORE}${TYPESCRIPT_TOOLING_IGNORE}`;

export const NPMIGNORE_DOC_ENGINE = `# Published: dist/doc_engine.wasm only.
src/
build.zig
build.zig.zon
.zig-cache/
zig-out/
**/*.zig
`;

/** Not listed in PUBLIC_PACKAGES.txt — block accidental npm publish. */
export const NPMIGNORE_PRIVATE_WORKSPACE = `# Private workspace package — not published to npm.
*
`;

/**
 * @param {string} name package.json "name"
 * @returns {string}
 */
export function npmIgnoreForPackage(name) {
  if (name === "@drwr/doc-engine") return NPMIGNORE_DOC_ENGINE;
  if (name === "@drwr/editor-shell") return NPMIGNORE_EDITOR_SHELL;
  return NPMIGNORE_STANDARD;
}

/** @returns {string[]} repo-relative package directories */
export function readPublicPackagePaths() {
  const text = readFileSync(PUBLIC_PACKAGES_FILE, "utf8");
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .filter((rel) => existsSync(join(repoRoot, rel, "package.json")));
}

/**
 * @param {string} srcStem e.g. `index` or `shell` (maps to src/index.ts or src/shell.ts)
 */
export function distExportEntry(srcStem = "index") {
  const srcFile = srcStem === "index" ? "./src/index.ts" : `./src/${srcStem}.ts`;
  const distBase = `./dist/${srcStem}`;
  return {
    types: `${distBase}.d.ts`,
    development: srcFile,
    import: `${distBase}.js`,
    default: `${distBase}.js`,
  };
}

/**
 * @param {string} packageDir absolute path to package root
 */
export function repositoryField(packageDir) {
  const directory = relative(repoRoot, packageDir).replaceAll("\\", "/");
  return {
    type: "git",
    url: REPOSITORY_BASE_URL,
    directory,
  };
}

/**
 * Merge consumption-ready fields into a public package manifest (does not write).
 * @param {string} packageDir
 * @param {Record<string, unknown>} pkg
 */
export function applyPublicPackageManifest(packageDir, pkg) {
  const name = pkg.name;
  if (typeof name !== "string" || !name.startsWith("@drwr/")) {
    throw new Error(`Not an @drwr package: ${packageDir}`);
  }

  delete pkg.private;

  pkg.license = PACKAGE_LICENSE;
  pkg.repository = repositoryField(packageDir);
  pkg.publishConfig = { access: "public", provenance: true };

  if (name === "@drwr/doc-engine") {
    pkg.type = "module";
    pkg.exports = {
      "./doc_engine.wasm": "./dist/doc_engine.wasm",
    };
    pkg.files = ["dist", "README.md", "LICENSE"];
    return pkg;
  }

  pkg.type = "module";

  /** @type {Record<string, unknown>} */
  const exports = {
    ".": distExportEntry("index"),
  };

  if (name === "@drwr/editor-shell") {
    exports["./styles.css"] = "./src/styles/index.css";
    exports["./fonts"] = distExportEntry("fonts");
    pkg.sideEffects = ["./src/styles/index.css", "./dist/fonts.js"];
    pkg.files = ["dist", "README.md", "LICENSE", "src/styles"];
  } else if (name === "@drwr/plugin-selection-groups") {
    exports["./shell"] = distExportEntry("shell");
    pkg.files = ["dist", "README.md", "LICENSE"];
  } else {
    if (pkg.sideEffects === false || pkg.sideEffects === undefined) {
      pkg.sideEffects = false;
    }
    pkg.files = ["dist", "README.md", "LICENSE"];
  }

  pkg.exports = exports;
  pkg.main = "./dist/index.js";
  pkg.types = "./dist/index.d.ts";

  const scripts = pkg.scripts && typeof pkg.scripts === "object" ? { ...pkg.scripts } : {};
  scripts.build = name === "@drwr/core" ? BUILD_SCRIPT_CORE : BUILD_SCRIPT;
  pkg.scripts = scripts;

  normalizeInternalDrwrRanges(pkg);
  applyPluginPeerDependencies(name, pkg);
  applyExtraDevDependencies(name, pkg);

  return pkg;
}

/** @param {string} name @param {Record<string, unknown>} pkg */
function applyExtraDevDependencies(name, pkg) {
  const extra = EXTRA_DEV_DEPS[name];
  if (!extra) return;
  const dev = pkg.devDependencies && typeof pkg.devDependencies === "object"
    ? { ...pkg.devDependencies }
    : {};
  for (const dep of extra) {
    dev[dep] = "*";
  }
  pkg.devDependencies = dev;
}

/**
 * In-repo workspace links use `*`. Published tarballs should pin semver at release time.
 * @param {Record<string, unknown>} pkg
 */
function normalizeInternalDrwrRanges(pkg) {
  for (const field of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const block = pkg[field];
    if (!block || typeof block !== "object") continue;
    for (const [dep, range] of Object.entries(block)) {
      if (dep.startsWith("@drwr/") && range === "workspace:*") {
        block[dep] = "*";
      }
    }
  }
}

/**
 * Replace in-repo `*` / caret ranges with pinned caret ranges for npm tarballs.
 * @param {Record<string, unknown>} pkg
 * @param {ReadonlyMap<string, string>} versionByName published @drwr/* versions
 */
export function pinInternalDrwrRangesForPublish(pkg, versionByName) {
  for (const field of ["dependencies", "peerDependencies", "optionalDependencies"]) {
    const block = pkg[field];
    if (!block || typeof block !== "object") continue;
    for (const dep of Object.keys(block)) {
      if (!dep.startsWith("@drwr/")) continue;
      const version = versionByName.get(dep);
      if (version) {
        block[dep] = `^${version}`;
      }
    }
  }
  return pkg;
}

/** @param {string} version */
export function bumpPatchVersion(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-.+)?$/.exec(version);
  if (!match) {
    throw new Error(`Invalid semver (expected major.minor.patch): ${version}`);
  }
  const patch = Number(match[3]) + 1;
  return `${match[1]}.${match[2]}.${patch}`;
}

/** @param {string} name @param {Record<string, unknown>} pkg */
function applyPluginPeerDependencies(name, pkg) {
  if (!name.startsWith("@drwr/plugin-")) return;

  const peer = pkg.peerDependencies && typeof pkg.peerDependencies === "object"
    ? { ...pkg.peerDependencies }
    : {};

  if (PLUGIN_PEER_CORE_ONLY.has(name)) {
    peer["@drwr/core"] = DRWR_VERSION_RANGE;
  } else if (PLUGIN_PEER_CORE_REACT.has(name)) {
    peer["@drwr/core"] = DRWR_VERSION_RANGE;
    peer["@drwr/react"] = DRWR_VERSION_RANGE;
  } else {
    peer["@drwr/core"] = DRWR_VERSION_RANGE;
  }

  pkg.peerDependencies = peer;

  const deps = pkg.dependencies && typeof pkg.dependencies === "object"
    ? { ...pkg.dependencies }
    : {};

  for (const key of Object.keys(deps)) {
    if (key.startsWith("@drwr/")) {
      delete deps[key];
    }
  }
  if (Object.keys(deps).length > 0) {
    pkg.dependencies = deps;
  } else {
    delete pkg.dependencies;
  }

  const dev = pkg.devDependencies && typeof pkg.devDependencies === "object"
    ? { ...pkg.devDependencies }
    : {};

  for (const key of ["@drwr/core", "@drwr/react"]) {
    if (peer[key] !== undefined && dev[key] === undefined) {
      dev[key] = "*";
    }
  }
  pkg.devDependencies = dev;
}

/**
 * @param {string} packageDir
 * @param {Record<string, unknown>} pkg
 * @returns {string[]} validation errors
 */
export function validatePublicPackageManifest(packageDir, pkg) {
  const errors = [];
  const name = pkg.name;

  if (pkg.private === true) {
    errors.push(`${name}: must not be "private"`);
  }

  if (name === "@drwr/doc-engine") {
    const wasmExport = pkg.exports?.["./doc_engine.wasm"];
    if (wasmExport !== "./dist/doc_engine.wasm") {
      errors.push(`${name}: exports["./doc_engine.wasm"] must point at dist/doc_engine.wasm`);
    }
    const files = pkg.files;
    if (!Array.isArray(files) || !files.includes("dist")) {
      errors.push(`${name}: files must include "dist"`);
    }
    if (!Array.isArray(files) || !files.includes("LICENSE")) {
      errors.push(`${name}: files must include "LICENSE"`);
    }
    if (pkg.license !== PACKAGE_LICENSE) {
      errors.push(`${name}: license must be "${PACKAGE_LICENSE}"`);
    }
    if (!existsSync(join(packageDir, "LICENSE"))) {
      errors.push(`${name}: missing LICENSE (run public-package-manifest.mjs --write)`);
    }
    return errors;
  }

  const rootExport = pkg.exports?.["."];
  if (!rootExport || rootExport.import !== "./dist/index.js") {
    errors.push(`${name}: exports["."].import must be ./dist/index.js`);
  }
  if (!rootExport || rootExport.development !== "./src/index.ts") {
    errors.push(`${name}: exports["."].development must be ./src/index.ts for monorepo dev`);
  }

  if (pkg.types !== "./dist/index.d.ts") {
    errors.push(`${name}: types must be ./dist/index.d.ts`);
  }

  const files = pkg.files;
  if (!Array.isArray(files) || !files.includes("dist")) {
    errors.push(`${name}: files must include "dist"`);
  }

  if (!Array.isArray(files) || !files.includes("LICENSE")) {
    errors.push(`${name}: files must include "LICENSE"`);
  }

  if (pkg.license !== PACKAGE_LICENSE) {
    errors.push(`${name}: license must be "${PACKAGE_LICENSE}"`);
  }

  if (!existsSync(join(packageDir, "LICENSE"))) {
    errors.push(`${name}: missing LICENSE (run public-package-manifest.mjs --write)`);
  }

  const expectedBuild = name === "@drwr/core" ? BUILD_SCRIPT_CORE : BUILD_SCRIPT;
  if (pkg.scripts?.build !== expectedBuild) {
    errors.push(`${name}: build script must emit dist JS + .d.ts`);
  }

  if (name.startsWith("@drwr/plugin-") && pkg.peerDependencies?.["@drwr/core"] !== DRWR_VERSION_RANGE) {
    errors.push(`${name}: peerDependencies["@drwr/core"] must be ${DRWR_VERSION_RANGE}`);
  }

  if (
    name.startsWith("@drwr/plugin-") &&
    pkg.dependencies &&
    Object.keys(pkg.dependencies).some((k) => k.startsWith("@drwr/"))
  ) {
    errors.push(`${name}: @drwr/* must be peer/dev deps, not runtime dependencies`);
  }

  return errors;
}

/**
 * @param {string} packageDir
 * @param {Record<string, unknown>} pkg
 * @returns {string[]} validation errors
 */
export function validatePublicPackageNpmIgnore(packageDir, pkg) {
  const errors = [];
  const name = pkg.name;
  if (typeof name !== "string" || !name.startsWith("@drwr/")) {
    return errors;
  }

  const expected = npmIgnoreForPackage(name);
  const npmignorePath = join(packageDir, ".npmignore");
  if (!existsSync(npmignorePath)) {
    errors.push(`${name}: missing .npmignore`);
    return errors;
  }

  const actual = readFileSync(npmignorePath, "utf8");
  if (actual !== expected) {
    errors.push(`${name}: .npmignore is out of date (run public-package-manifest.mjs --write)`);
  }

  return errors;
}

function readPackageJson(packageDir) {
  return JSON.parse(readFileSync(join(packageDir, "package.json"), "utf8"));
}

/** @param {{ write?: boolean }} [options] */
export function syncAllPublicPackageManifests(options = {}) {
  const errors = [];
  for (const rel of readPublicPackagePaths()) {
    const dir = join(repoRoot, rel);
    const before = readPackageJson(dir);
    const next = applyPublicPackageManifest(dir, structuredClone(before));
    if (options.write) {
      copyFileSync(ROOT_LICENSE_FILE, join(dir, "LICENSE"));
      writeFileSync(join(dir, "package.json"), `${JSON.stringify(next, null, 2)}\n`);
      writeFileSync(join(dir, ".npmignore"), npmIgnoreForPackage(next.name));
      if (next.name !== "@drwr/doc-engine") {
        writeFileSync(
          join(dir, "tsconfig.emit.json"),
          `${JSON.stringify(EMIT_TSCONFIG, null, 2)}\n`,
        );
      }
    }
    errors.push(...validatePublicPackageManifest(dir, next));
    errors.push(...validatePublicPackageNpmIgnore(dir, next));
  }
  if (options.write) {
    errors.push(...syncConsumingReadmes({ write: true }));
  } else {
    errors.push(...syncConsumingReadmes({ write: false }));
  }
  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const write = process.argv.includes("--write");
  const errors = syncAllPublicPackageManifests({ write });
  if (errors.length > 0) {
    console.error(errors.join("\n"));
    process.exit(1);
  }
  console.error(write ? "Updated public package manifests." : "Public package manifests OK.");
}