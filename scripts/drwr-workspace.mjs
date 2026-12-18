#!/usr/bin/env node
/**
 * Public monorepo task runner: discover npm workspaces, order by @drwr/* deps,
 * run a script in each package via `npm run <task> -w <name>`.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");

const TASKS = new Set(["build", "test", "typecheck", "clean"]);

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

/** @returns {{ name: string, dir: string, pkg: Record<string, unknown> }[]} */
function discoverWorkspacePackages() {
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
function workspaceDependencyNames(entry, workspaceNames) {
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

/**
 * @param {ReturnType<typeof discoverWorkspacePackages>} packages
 * @param {string[]} [onlyNames] — run these packages (plus transitive workspace deps)
 */
function topologicalOrder(packages, onlyNames) {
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
  console.log(`Usage: node scripts/drwr-workspace.mjs <task> [package...]

Tasks: build | test | typecheck | clean | deps
  deps          Print a mermaid dependency graph (no npm scripts run)

Optional package names (e.g. @drwr/core @drwr/embed) limit the run to those
workspaces and their workspace dependencies (dependency-first order).

Examples:
  npm run build
  node scripts/drwr-workspace.mjs build @drwr/editor-shell
`);
}

function main() {
  const [task, ...packageArgs] = process.argv.slice(2);
  if (!task || task === "-h" || task === "--help") {
    printHelp();
    process.exit(task ? 0 : 1);
  }

  const packages = discoverWorkspacePackages();

  if (task === "deps") {
    printDepsGraph(packages);
    return;
  }

  if (!TASKS.has(task)) {
    console.error(`Unknown task: ${task}`);
    printHelp();
    process.exit(1);
  }

  const onlyNames = packageArgs.length > 0 ? packageArgs : undefined;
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

main();