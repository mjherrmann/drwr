#!/usr/bin/env node
/**
 * Public monorepo task runner: discover npm workspaces, order by @drwr/* deps,
 * run a script in each package via `npm run <task> -w <name>`.
 *
 * `build`, `test`, and `typecheck` default to git-affected workspaces (changed +
 * transitive dependents). Pass `--full` for the entire monorepo.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createNpmAuthEnv } from "./npm-auth-env.mjs";
import {
  bumpPatchVersion,
  pinInternalDrwrRangesForPublish,
  readPublicPackagePaths,
} from "./public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const TASKS = new Set(["build", "test", "typecheck", "clean", "publish"]);
const INCREMENTAL_DEFAULT_TASKS = new Set(["build", "test", "typecheck", "publish"]);

/** Repo-wide changes — run every workspace. */
const AFFECTS_ALL_EXACT = new Set([
  "package.json",
  "package-lock.json",
  "tsconfig.base.json",
  "vitest.config.ts",
]);

const AFFECTS_ALL_PREFIXES = [
  "scripts/drwr-workspace",
  "scripts/public-package-manifest",
  ".github/",
];

/** Points at the last successful npm publish commit (force-updated each release). */
export const PUBLISH_SINCE_TAG = "drwr/npm-published";

/** Immutable release tags: `drwr/npm-published/<timestamp>`. */
export const PUBLISH_TAG_PREFIX = `${PUBLISH_SINCE_TAG}/`;

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** @returns {{ name: string, dir: string, pkg: Record<string, unknown> }[]} */
export function discoverWorkspacePackages() {
  const rootPkg = readJson(join(repoRoot, "package.json"));
  const patterns = rootPkg.workspaces ?? [];
  const dirs = new Set();

  for (const pattern of patterns) {
    if (!pattern.endsWith("/*")) continue;
    const base = join(repoRoot, pattern.slice(0, -2));
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = join(base, entry.name);
      try {
        readFileSync(join(dir, "package.json"));
        dirs.add(dir);
      } catch {
        // not a package
      }
    }
  }

  return [...dirs].map((dir) => {
    const pkg = readJson(join(dir, "package.json"));
    if (typeof pkg.name !== "string") {
      throw new Error(`Missing name in ${join(dir, "package.json")}`);
    }
    return { name: pkg.name, dir, pkg };
  });
}

/** @param {ReturnType<typeof discoverWorkspacePackages>[number]} entry */
export function workspaceDependencyNames(entry, workspaceNames) {
  const fields = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
  const names = new Set();
  for (const field of fields) {
    const block = entry.pkg[field];
    if (!block || typeof block !== "object") continue;
    for (const [dep, range] of Object.entries(block)) {
      if (workspaceNames.has(dep) && range === "*") names.add(dep);
    }
  }
  return [...names];
}

/** @param {Map<string, string[]>} depsOf */
export function buildReverseDependencyMap(depsOf) {
  /** @type {Map<string, string[]>} */
  const reverse = new Map();
  for (const name of depsOf.keys()) {
    reverse.set(name, []);
  }
  for (const [name, deps] of depsOf) {
    for (const dep of deps) {
      reverse.get(dep)?.push(name);
    }
  }
  for (const list of reverse.values()) {
    list.sort();
  }
  return reverse;
}

/**
 * @param {string[]} seeds — directly changed packages
 * @param {Map<string, string[]>} reverseDeps
 */
export function expandTransitiveDependents(seeds, reverseDeps) {
  const out = new Set(seeds);
  const stack = [...seeds];
  while (stack.length > 0) {
    const name = stack.pop();
    for (const dependent of reverseDeps.get(name) ?? []) {
      if (!out.has(dependent)) {
        out.add(dependent);
        stack.push(dependent);
      }
    }
  }
  return [...out];
}

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {string[]} changedFiles — repo-relative POSIX paths
 */
export function seedsFromChangedFiles(packages, changedFiles, options = {}) {
  const ignoreGlobalAffectsAll = options.ignoreGlobalAffectsAll === true;
  const byRelDir = packages
    .map((p) => ({ name: p.name, relDir: relative(repoRoot, p.dir).replaceAll("\\", "/") }))
  /** @type {Set<string>} */
  const seeds = new Set();

  for (const file of changedFiles) {
    const normalized = file.replaceAll("\\", "/");
    if (!ignoreGlobalAffectsAll) {
      if (AFFECTS_ALL_EXACT.has(normalized)) {
        return { seeds: null, affectsAll: true };
      }
      if (AFFECTS_ALL_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
        return { seeds: null, affectsAll: true };
      }
    }
    for (const { name, relDir } of byRelDir) {
      if (normalized === relDir || normalized.startsWith(`${relDir}/`)) {
        seeds.add(name);
      }
    }
  }

  return { seeds: [...seeds].sort(), affectsAll: false };
}

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {string[]} [onlyNames] — run these packages (plus transitive workspace deps)
 */
export function topologicalOrder(packages, onlyNames) {
  const byName = new Map(packages.map((p) => [p.name, p]));
  const workspaceNames = new Set(packages.map((p) => p.name));

  /** @type {Map<string, string[]>} */
  const depsOf = new Map();
  for (const p of packages) {
    depsOf.set(p.name, workspaceDependencyNames(p, workspaceNames));
  }

  let active = new Set(packages.map((p) => p.name));
  if (onlyNames?.length) {
    const needed = new Set(onlyNames);
    const stack = [...onlyNames];
    while (stack.length) {
      const name = stack.pop();
      for (const dep of depsOf.get(name) ?? []) {
        if (!needed.has(dep)) {
          needed.add(dep);
          stack.push(dep);
        }
      }
    }
    active = needed;
  }

  const order = [];
  const pending = new Set([...active]);
  while (pending.size > 0) {
    const ready = [...pending].filter((name) =>
      (depsOf.get(name) ?? []).every((d) => !pending.has(d)),
    );
    if (ready.length === 0) {
      throw new Error(`Workspace dependency cycle among: ${[...pending].join(", ")}`);
    }
    ready.sort();
    for (const name of ready) {
      pending.delete(name);
      order.push(byName.get(name));
    }
  }
  return order;
}

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {string} sinceRef — git ref or SHA to compare against HEAD
 */
/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {string} sinceRef
 * @param {{ publishOnly?: boolean }} [options]
 */
export function affectedPackageNames(packages, sinceRef, options = {}) {
  const publishOnly = options.publishOnly === true;
  const changed = gitChangedFiles(sinceRef);
  if (changed === null) {
    if (publishOnly) {
      return {
        names: [],
        affectsAll: false,
        changedFiles: [],
        reason: "git unavailable (publish skipped)",
      };
    }
    return { names: undefined, affectsAll: true, changedFiles: [], reason: "git unavailable" };
  }

  const { seeds, affectsAll } = seedsFromChangedFiles(packages, changed, {
    ignoreGlobalAffectsAll: publishOnly,
  });
  if (affectsAll && !publishOnly) {
    return { names: undefined, affectsAll: true, changedFiles: changed, reason: "global change" };
  }
  if (seeds.length === 0) {
    return { names: [], affectsAll: false, changedFiles: changed, reason: "no workspace paths" };
  }

  const workspaceNames = new Set(packages.map((p) => p.name));
  /** @type {Map<string, string[]>} */
  const depsOf = new Map();
  for (const p of packages) {
    depsOf.set(p.name, workspaceDependencyNames(p, workspaceNames));
  }
  const reverse = buildReverseDependencyMap(depsOf);
  const names = expandTransitiveDependents(seeds, reverse).sort();
  return { names, affectsAll: false, changedFiles: changed, seeds, reason: "changed + dependents" };
}

function gitMergeBase(ref) {
  const result = spawnSync("git", ["merge-base", "HEAD", ref], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (result.status === 0 && result.stdout.trim()) {
    return result.stdout.trim();
  }
  return ref;
}

/** @returns {string[] | null} null => treat as full workspace (git failed) */
function gitChangedFiles(sinceRef) {
  const base = gitMergeBase(sinceRef);
  const result = spawnSync("git", ["diff", "--name-only", base, "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  if (result.status !== 0) {
    return null;
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function gitRefExists(ref) {
  const result = spawnSync("git", ["rev-parse", "--verify", `${ref}^{commit}`], {
    cwd: repoRoot,
    encoding: "utf8",
  });
  return result.status === 0;
}

function githubPushBeforeSha() {
  const fromEnv = process.env.GITHUB_EVENT_BEFORE;
  if (typeof fromEnv === "string" && fromEnv && !/^0+$/.test(fromEnv)) {
    return fromEnv;
  }
  const eventPath = process.env.GITHUB_EVENT_PATH;
  if (eventPath) {
    try {
      const event = JSON.parse(readFileSync(eventPath, "utf8"));
      const before = event?.before;
      if (typeof before === "string" && before && !/^0+$/.test(before)) {
        return before;
      }
    } catch {
      // not a push payload or unreadable
    }
  }
  return undefined;
}

function resolveSinceRefFallbackChain() {
  const pushBefore = githubPushBeforeSha();
  if (pushBefore) return pushBefore;
  if (process.env.GITHUB_BASE_SHA) return process.env.GITHUB_BASE_SHA;
  for (const candidate of ["origin/main", "main"]) {
    if (gitRefExists(candidate)) return candidate;
  }
  return "HEAD~1";
}

/** Default base ref for build/test/typecheck incremental scope. */
export function resolveSinceRef(explicitSince) {
  if (explicitSince) return explicitSince;
  if (process.env.DRWR_SINCE) return process.env.DRWR_SINCE;
  return resolveSinceRefFallbackChain();
}

/** Publish incremental scope compares against the last npm publish tag when present. */
export function resolvePublishSinceRef(explicitSince) {
  if (explicitSince) return explicitSince;
  if (process.env.DRWR_SINCE) return process.env.DRWR_SINCE;
  if (gitRefExists(PUBLISH_SINCE_TAG)) return PUBLISH_SINCE_TAG;
  return resolveSinceRefFallbackChain();
}

/** @param {string[]} names @param {Map<string, string>} versions */
export function formatPublishTagMessage(names, versions) {
  return names.map((name) => `${name}@${versions.get(name)}`).join(", ");
}

/** @param {string} commitSha */
function publishTimestampTagName(commitSha) {
  const stamp = new Date().toISOString().replace(/[-:.]/g, "").slice(0, 15);
  return `${PUBLISH_TAG_PREFIX}${stamp}Z-${commitSha.slice(0, 7)}`;
}

/**
 * @param {string} task
 * @param {{ full?: boolean, since?: string, affected?: boolean, packageArgs?: string[] }} opts
 */
export function shouldUseIncrementalScope(
  task,
  { full = false, since, affected = false, packageArgs = [] } = {},
) {
  if (!INCREMENTAL_DEFAULT_TASKS.has(task)) return false;
  if (full || process.env.DRWR_FULL === "1") return false;
  if (packageArgs.length > 0) return Boolean(since || affected);
  return true;
}

/** @param {string[]} argv slice after node script */
export function parseCliArgs(argv) {
  /** @type {{ task?: string, packageArgs: string[], since?: string, affected: boolean, full: boolean, dryRun: boolean, noGit: boolean, noBump: boolean }} */
  const out = {
    packageArgs: [],
    affected: false,
    full: false,
    dryRun: false,
    noGit: false,
    noBump: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      out.dryRun = true;
      continue;
    }
    if (arg === "--no-git") {
      out.noGit = true;
      continue;
    }
    if (arg === "--no-bump") {
      out.noBump = true;
      continue;
    }
    if (arg === "--full") {
      out.full = true;
      continue;
    }
    if (arg === "--affected") {
      out.affected = true;
      continue;
    }
    if (arg === "--since") {
      out.since = argv[++i];
      continue;
    }
    if (arg.startsWith("--since=")) {
      out.since = arg.slice("--since=".length);
      continue;
    }
    if (!out.task) {
      out.task = arg;
      continue;
    }
    out.packageArgs.push(arg);
  }
  return out;
}

function hasScript(entry, task) {
  const scripts = entry.pkg.scripts;
  return Boolean(scripts && typeof scripts === "object" && task in scripts);
}

function runNpmScript(task, packageName) {
  const result = spawnSync("npm", ["run", task, "-w", packageName], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function printDepsGraph(packages) {
  const workspaceNames = new Set(packages.map((p) => p.name));
  console.log("```mermaid");
  console.log("flowchart BT");
  for (const p of packages) {
    const id = p.name.replace(/[^a-zA-Z0-9_]/g, "_");
    console.log(`  ${id}["${p.name}"]`);
  }
  for (const p of packages) {
    const from = p.name.replace(/[^a-zA-Z0-9_]/g, "_");
    for (const dep of workspaceDependencyNames(p, workspaceNames)) {
      const to = dep.replace(/[^a-zA-Z0-9_]/g, "_");
      console.log(`  ${from} --> ${to}`);
    }
  }
  console.log("```");
}

function printHelp() {
  console.log(`Usage: node scripts/drwr-workspace.mjs <task> [options] [package...]

Tasks: build | test | typecheck | clean | publish | deps | affected
  deps          Print a mermaid dependency graph (no npm scripts run)
  affected      Print affected workspace names (for CI); does not run scripts
  publish       Bump, build, and npm publish PUBLIC_PACKAGES.txt entries

Options:
  --full        Run every workspace (skip git-affected filtering)
  --since <ref> Git base for affected scope (publish default: DRWR_SINCE, then tag
                drwr/npm-published, then GITHUB_EVENT_BEFORE / origin/main / HEAD~1)
  --affected    Force git-affected scope when listing explicit package names too
  --dry-run     (publish) log bumps without writing, publishing, or committing
  --no-git      (publish) skip commit/push of version bumps
  --no-bump     (publish) publish current package.json versions (e.g. 1.0.0 first release)

build | test | typecheck | publish use git-affected scope by default when no package
names are passed. publish --full publishes every package in PUBLIC_PACKAGES.txt (first
release).

Environment (publish): CI uses OIDC (npm trusted publishing). Local: NPM_TOKEN only. NPM_PROVENANCE=1.

Optional package names (e.g. @drwr/core) target only those workspaces (+ deps) unless
--since / --affected is also set.

Examples:
  npm run build
  npm run build:full
  node scripts/drwr-workspace.mjs test --since origin/main
  node scripts/drwr-workspace.mjs affected --since \${{ github.event.pull_request.base.sha }}
  npm run publish:full -- --no-git
`);
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}

/** @returns {Map<string, { dir: string, relDir: string }>} */
export function publicPackageIndex() {
  /** @type {Map<string, { dir: string, relDir: string }>} */
  const map = new Map();
  for (const relDir of readPublicPackagePaths()) {
    const dir = join(repoRoot, relDir);
    const pkg = readJson(join(dir, "package.json"));
    if (typeof pkg.name !== "string") {
      throw new Error(`Missing name in ${relDir}/package.json`);
    }
    map.set(pkg.name, { dir, relDir });
  }
  return map;
}

/** @param {Map<string, { dir: string, relDir: string }>} index */
export function readPublicVersions(index) {
  /** @type {Map<string, string>} */
  const versions = new Map();
  for (const [name, { dir }] of index) {
    const pkg = readJson(join(dir, "package.json"));
    if (typeof pkg.version !== "string") {
      throw new Error(`${name}: missing version`);
    }
    versions.set(name, pkg.version);
  }
  return versions;
}

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} allPackages
 * @param {{ full: boolean, since: string }} scope
 */
export function resolvePublishNames(allPackages, scope) {
  const publicIndex = publicPackageIndex();
  const publicNames = new Set(publicIndex.keys());
  const packages = allPackages.filter((p) => publicNames.has(p.name));

  if (scope.full) {
    return { names: topologicalOrder(packages).map((p) => p.name), reason: "full" };
  }

  const info = affectedPackageNames(packages, scope.since, { publishOnly: true });
  const affectedSet = new Set(info.names.filter((n) => publicNames.has(n)));
  const names = topologicalOrder(packages)
    .map((p) => p.name)
    .filter((n) => affectedSet.has(n));
  return {
    names,
    reason: info.reason,
    seeds: info.seeds,
    changedFiles: info.changedFiles,
  };
}

function bumpPublishVersions(names, versions, index, dryRun) {
  for (const name of names) {
    const current = versions.get(name);
    if (!current) throw new Error(`Not a public package: ${name}`);
    const next = bumpPatchVersion(current);
    versions.set(name, next);
    if (dryRun) {
      console.error(`[dry-run] ${name} ${current} -> ${next}`);
      continue;
    }
    const entry = index.get(name);
    if (!entry) throw new Error(`Missing package dir for ${name}`);
    const pkgPath = join(entry.dir, "package.json");
    const pkg = readJson(pkgPath);
    pkg.version = next;
    writeJson(pkgPath, pkg);
    console.error(`Bumped ${name} to ${next}`);
  }
  if (!dryRun && names.length > 0) {
    const lock = spawnSync("npm", ["install", "--package-lock-only"], {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    if (lock.status !== 0) {
      process.exit(lock.status ?? 1);
    }
  }
}

function npmVersionOnRegistry(name, version) {
  const result = spawnSync(
    "npm",
    ["view", `${name}@${version}`, "version", "--registry=https://registry.npmjs.org/"],
    {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: process.env,
    },
  );
  return result.status === 0 && result.stdout.trim() === version;
}

function isAlreadyPublishedError(output) {
  return /cannot publish over the previously published versions/i.test(output);
}

function publishNpmAuthToken() {
  return process.env.NPM_TOKEN;
}

function hasPublishCredentials() {
  if (publishNpmAuthToken()) return true;
  // npm trusted publishing (OIDC) on GitHub Actions when ci.yml is registered per package.
  return process.env.GITHUB_ACTIONS === "true";
}

function npmPublishPackage(packageDir, versionByName, dryRun, npmEnv) {
  const pkgPath = join(packageDir, "package.json");
  const originalText = readFileSync(pkgPath, "utf8");
  const pkg = JSON.parse(originalText);
  const name = pkg.name;
  const version = pkg.version;

  if (!existsSync(join(packageDir, "dist"))) {
    throw new Error(`${name}: dist/ missing — run build before publish`);
  }

  if (npmVersionOnRegistry(name, version)) {
    console.error(`Skip publish ${name}@${version} (already on registry)`);
    return;
  }

  if (dryRun) {
    console.error(`[dry-run] would publish ${name}@${version}`);
    return;
  }

  const forPublish = pinInternalDrwrRangesForPublish(structuredClone(pkg), versionByName);
  delete forPublish.private;
  writeJson(pkgPath, forPublish);
  try {
    /** @type {string[]} */
    const publishArgs = ["publish", "--access", "public", "--ignore-scripts"];
    if (process.env.NPM_PROVENANCE === "1") {
      publishArgs.push("--provenance");
    }
    const result = spawnSync("npm", [...publishArgs, "-w", name], {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: npmEnv,
    });
    const publishLog = `${result.stdout ?? ""}${result.stderr ?? ""}`;
    if (result.status !== 0) {
      if (isAlreadyPublishedError(publishLog)) {
        console.error(`Skip publish ${name}@${version} (already on registry)`);
        return;
      }
      if (publishLog) process.stderr.write(publishLog);
      process.exit(result.status ?? 1);
    }
    if (publishLog) process.stderr.write(publishLog);
    console.error(`Published ${name}@${version}`);
  } finally {
    writeFileSync(pkgPath, originalText);
  }
}

function commitPublishRelease(names, index, dryRun, noGit) {
  if (dryRun || noGit || names.length === 0) {
    if (dryRun) console.error("[dry-run] skip git commit");
    return;
  }
  const gitIdentity = [
    [
      "user.email",
      process.env.GIT_AUTHOR_EMAIL ?? "41898282+github-actions[bot]@users.noreply.github.com",
    ],
    ["user.name", process.env.GIT_AUTHOR_NAME ?? "github-actions[bot]"],
  ];
  for (const [key, value] of gitIdentity) {
    const cfg = spawnSync("git", ["config", key, value], { cwd: repoRoot, encoding: "utf8" });
    if (cfg.status !== 0) {
      process.exit(cfg.status ?? 1);
    }
  }
  const addPaths = ["package-lock.json"];
  for (const name of names) {
    const rel = index.get(name)?.relDir;
    if (rel) addPaths.push(`${rel}/package.json`);
  }
  const add = spawnSync("git", ["add", ...addPaths], { cwd: repoRoot, encoding: "utf8" });
  if (add.status !== 0) {
    console.error(add.stderr || add.stdout);
    process.exit(add.status ?? 1);
  }
  const message = `chore(release): publish ${names.join(", ")} [skip ci]`;
  const commit = spawnSync("git", ["commit", "-m", message], { cwd: repoRoot, encoding: "utf8" });
  if (commit.status !== 0) {
    const status = spawnSync("git", ["status", "--porcelain"], { cwd: repoRoot, encoding: "utf8" });
    if (!status.stdout.trim()) {
      console.error("Nothing to commit after publish.");
      return;
    }
    console.error(commit.stderr || commit.stdout);
    process.exit(commit.status ?? 1);
  }
  const push = spawnSync("git", ["push"], { cwd: repoRoot, stdio: "inherit" });
  if (push.status !== 0) {
    process.exit(push.status ?? 1);
  }
}

/** @param {string[]} names @param {Map<string, string>} versions */
function pushPublishReleaseTags(names, versions, dryRun, noGit) {
  if (dryRun || noGit || names.length === 0) {
    if (dryRun) console.error("[dry-run] skip publish git tags");
    return;
  }
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: repoRoot, encoding: "utf8" });
  if (head.status !== 0) {
    console.error(head.stderr || head.stdout);
    process.exit(head.status ?? 1);
  }
  const sha = head.stdout.trim();
  const message = `npm publish: ${formatPublishTagMessage(names, versions)}`;
  const immutableTag = publishTimestampTagName(sha);
  for (const tag of [immutableTag, PUBLISH_SINCE_TAG]) {
    const force = tag === PUBLISH_SINCE_TAG;
    const args = ["tag", "-a", tag, "-m", message, sha];
    if (force) args.splice(1, 0, "-f");
    const tagged = spawnSync("git", args, { cwd: repoRoot, encoding: "utf8" });
    if (tagged.status !== 0) {
      console.error(tagged.stderr || tagged.stdout);
      process.exit(tagged.status ?? 1);
    }
  }
  const pushImmutable = spawnSync("git", ["push", "origin", `refs/tags/${immutableTag}`], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  if (pushImmutable.status !== 0) {
    process.exit(pushImmutable.status ?? 1);
  }
  const pushMarker = spawnSync(
    "git",
    ["push", "origin", `refs/tags/${PUBLISH_SINCE_TAG}`, "--force"],
    { cwd: repoRoot, stdio: "inherit" },
  );
  if (pushMarker.status !== 0) {
    process.exit(pushMarker.status ?? 1);
  }
  console.error(`Tagged ${immutableTag} and ${PUBLISH_SINCE_TAG} at ${sha.slice(0, 7)}`);
}

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {{ full: boolean, since?: string, affected: boolean, dryRun: boolean, noGit: boolean, packageArgs: string[] }} opts
 */
function runPublishTask(packages, opts) {
  const sinceRef = resolvePublishSinceRef(opts.since);
  const index = publicPackageIndex();
  /** @type {string[]} */
  let names;
  /** @type {string} */
  let reason;
  /** @type {string[] | undefined} */
  let seeds;

  if (opts.packageArgs.length > 0) {
    const publicNames = new Set(index.keys());
    const only = opts.packageArgs.filter((n) => publicNames.has(n));
    const publicPkgs = packages.filter((p) => publicNames.has(p.name));
    names = topologicalOrder(publicPkgs, only)
      .map((p) => p.name)
      .filter((n) => only.includes(n));
    reason = "explicit packages";
    seeds = only;
  } else {
    const resolved = resolvePublishNames(packages, { full: opts.full, since: sinceRef });
    names = resolved.names;
    reason = resolved.reason;
    seeds = resolved.seeds;
    if (shouldUseIncrementalScope("publish", opts) && !opts.full) {
      logAffectedSummary(
        {
          names,
          affectsAll: false,
          changedFiles: resolved.changedFiles ?? [],
          seeds,
          reason,
        },
        sinceRef,
      );
    }
  }

  console.error(
    `Publish scope (${reason})${seeds?.length ? ` seeds: ${seeds.join(", ")}` : ""}`,
  );

  if (names.length === 0) {
    console.error("No public packages to publish.");
    return;
  }

  console.error(`Packages (${names.length}): ${names.join(", ")}`);

  if (!opts.dryRun && !hasPublishCredentials()) {
    console.error(
      "NPM_TOKEN is required to publish locally on npm 11+ (or pass --dry-run). CI uses npm trusted publishing (OIDC).",
    );
    process.exit(1);
  }

  const versions = readPublicVersions(index);
  if (opts.noBump) {
    console.error("Skipping version bump (--no-bump)");
  } else {
    bumpPublishVersions(names, versions, index, opts.dryRun);
  }

  const skipBuild = process.env.DRWR_PUBLISH_SKIP_BUILD === "1";
  if (!skipBuild) {
    const buildOrder = topologicalOrder(
      packages.filter((p) => index.has(p.name)),
      names,
    );
    for (const entry of buildOrder) {
      if (!hasScript(entry, "build")) continue;
      if (opts.dryRun) {
        console.error(`[dry-run] build ${entry.name}`);
        continue;
      }
      console.log(`\n> build ${entry.name}`);
      runNpmScript("build", entry.name);
    }
  } else {
    console.error("Skipping publish-time build (DRWR_PUBLISH_SKIP_BUILD=1)");
  }

  const publishOrder = topologicalOrder(
    packages.filter((p) => index.has(p.name)),
    names,
  );
  const useOidc = process.env.GITHUB_ACTIONS === "true";
  const localAuth = useOidc ? null : createNpmAuthEnv(publishNpmAuthToken());
  const npmPublishEnv = localAuth?.env ?? process.env;
  try {
    for (const entry of publishOrder) {
      if (!names.includes(entry.name)) continue;
      console.log(`\n> publish ${entry.name}`);
      npmPublishPackage(entry.dir, versions, opts.dryRun, npmPublishEnv);
    }
  } finally {
    localAuth?.dispose();
  }

  commitPublishRelease(names, index, opts.dryRun, opts.noGit);
  pushPublishReleaseTags(names, versions, opts.dryRun, opts.noGit);
}

function logAffectedSummary(info, sinceRef) {
  const { names, affectsAll, changedFiles, seeds, reason } = info;
  console.log(`Incremental run since ${sinceRef} (${reason}, ${changedFiles.length} file(s) changed)`);
  if (seeds?.length) {
    console.log(`  Direct: ${seeds.join(", ")}`);
  }
  if (affectsAll || names === undefined) {
    console.log("  Workspaces: all");
    return;
  }
  if (names.length === 0) {
    console.log("  Workspaces: none");
    return;
  }
  console.log(`  Workspaces (${names.length}): ${names.join(", ")}`);
}

function main() {
  const { task, packageArgs, since, affected, full, dryRun, noGit, noBump } = parseCliArgs(
    process.argv.slice(2),
  );
  if (!task || task === "-h" || task === "--help") {
    printHelp();
    process.exit(task ? 0 : 1);
  }

  const packages = discoverWorkspacePackages();

  if (task === "deps") {
    printDepsGraph(packages);
    return;
  }

  if (task === "publish") {
    runPublishTask(packages, { full, since, affected, dryRun, noGit, noBump, packageArgs });
    return;
  }

  let onlyNames = packageArgs.length > 0 ? [...packageArgs] : undefined;

  const useAffected =
    shouldUseIncrementalScope(task, { full, since, affected, packageArgs }) || task === "affected";
  let sinceRef;
  if (useAffected || task === "affected") {
    sinceRef = resolveSinceRef(since);
    const info = affectedPackageNames(packages, sinceRef);
    logAffectedSummary(info, sinceRef);

    if (task === "affected") {
      if (info.affectsAll || info.names === undefined) {
        console.log(packages.map((p) => p.name).sort().join("\n"));
      } else {
        console.log(info.names.join("\n"));
      }
      return;
    }

    if (info.affectsAll || info.names === undefined) {
      onlyNames = onlyNames ?? undefined;
    } else if (info.names.length === 0 && !onlyNames?.length) {
      console.log(`\n> ${task} skipped (no affected workspaces)`);
      return;
    } else if (info.names.length > 0) {
      onlyNames = onlyNames
        ? [...new Set([...onlyNames, ...info.names])].sort()
        : info.names;
    }
  }

  if (!TASKS.has(task)) {
    console.error(`Unknown task: ${task}`);
    printHelp();
    process.exit(1);
  }

  let order = topologicalOrder(packages, onlyNames);
  if (task === "clean") {
    order = [...order].reverse();
  }

  for (const entry of order) {
    if (!hasScript(entry, task)) continue;
    console.log(`\n> ${task} ${entry.name}`);
    runNpmScript(task, entry.name);
  }
}

const isMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  main();
}