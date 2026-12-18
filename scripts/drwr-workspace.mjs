#!/usr/bin/env node
/**
 * Public monorepo task runner: discover npm workspaces, order by @drwr/* deps,
 * run a script in each package via `npm run <task> -w <name>`.
 *
 * `build`, `test`, and `typecheck` default to git-affected workspaces (changed +
 * transitive dependents). Pass `--full` for the entire monorepo.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const TASKS = new Set(["build", "test", "typecheck", "clean"]);
const INCREMENTAL_DEFAULT_TASKS = new Set(["build", "test", "typecheck"]);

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
export function seedsFromChangedFiles(packages, changedFiles) {
  const byRelDir = packages
    .map((p) => ({ name: p.name, relDir: relative(repoRoot, p.dir).replaceAll("\\", "/") }))
  /** @type {Set<string>} */
  const seeds = new Set();

  for (const file of changedFiles) {
    const normalized = file.replaceAll("\\", "/");
    if (AFFECTS_ALL_EXACT.has(normalized)) {
      return { seeds: null, affectsAll: true };
    }
    if (AFFECTS_ALL_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
      return { seeds: null, affectsAll: true };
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
export function affectedPackageNames(packages, sinceRef) {
  const changed = gitChangedFiles(sinceRef);
  if (changed === null) {
    return { names: undefined, affectsAll: true, changedFiles: [], reason: "git unavailable" };
  }

  const { seeds, affectsAll } = seedsFromChangedFiles(packages, changed);
  if (affectsAll) {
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

function resolveSinceRef(explicitSince) {
  if (explicitSince) return explicitSince;
  if (process.env.DRWR_SINCE) return process.env.DRWR_SINCE;
  if (process.env.GITHUB_BASE_SHA) return process.env.GITHUB_BASE_SHA;
  for (const candidate of ["origin/main", "main"]) {
    const verify = spawnSync("git", ["rev-parse", "--verify", candidate], {
      cwd: repoRoot,
      encoding: "utf8",
    });
    if (verify.status === 0) return candidate;
  }
  return "HEAD~1";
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
  /** @type {{ task?: string, packageArgs: string[], since?: string, affected: boolean, full: boolean }} */
  const out = { packageArgs: [], affected: false, full: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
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

Tasks: build | test | typecheck | clean | deps | affected
  deps          Print a mermaid dependency graph (no npm scripts run)
  affected      Print affected workspace names (for CI); does not run scripts

Options:
  --full        Run every workspace (skip git-affected filtering)
  --since <ref> Git base for affected scope (default: DRWR_SINCE, GITHUB_BASE_SHA,
                origin/main, or HEAD~1)
  --affected    Force git-affected scope when listing explicit package names too

build | test | typecheck use git-affected scope by default when no package names are passed.

Optional package names (e.g. @drwr/core) target only those workspaces (+ deps) unless
--since / --affected is also set.

Examples:
  npm run build
  npm run build:full
  node scripts/drwr-workspace.mjs test --since origin/main
  node scripts/drwr-workspace.mjs affected --since \${{ github.event.pull_request.base.sha }}
`);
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
  const { task, packageArgs, since, affected, full } = parseCliArgs(process.argv.slice(2));
  if (!task || task === "-h" || task === "--help") {
    printHelp();
    process.exit(task ? 0 : 1);
  }

  const packages = discoverWorkspacePackages();

  if (task === "deps") {
    printDepsGraph(packages);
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