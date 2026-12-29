#!/usr/bin/env node
/**
 * Register npm trusted publishers (GitHub Actions → ci.yml) for every @drwr/*
 * package in PUBLIC_PACKAGES.txt. Run once per machine after packages exist on npm:
 *
 *   NPM_TOKEN=npm_… npm run trust:github-ci
 *
 * Requires npm CLI 11.15+ and package owner login (same as publish).
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readPublicPackagePaths } from "./public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_REPOSITORY = "mjherrmann/drwr";
const DEFAULT_WORKFLOW = "ci.yml";

function readPackageName(relDir) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, relDir, "package.json"), "utf8"));
  if (typeof pkg.name !== "string") {
    throw new Error(`Missing name in ${relDir}/package.json`);
  }
  return pkg.name;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const repository = process.env.NPM_TRUST_REPOSITORY ?? DEFAULT_REPOSITORY;
  const workflowFile = process.env.NPM_TRUST_WORKFLOW ?? DEFAULT_WORKFLOW;

  if (!dryRun && !process.env.NPM_TOKEN) {
    console.error("NPM_TOKEN is required (or pass --dry-run).");
    process.exit(1);
  }

  for (const rel of readPublicPackagePaths()) {
    const name = readPackageName(rel);
    const args = [
      "trust",
      "github",
      name,
      "--repository",
      repository,
      "--file",
      workflowFile,
      "-y",
    ];
    if (dryRun) args.push("--dry-run");
    console.error(`> npm ${args.join(" ")}`);
    const result = spawnSync("npm", args, {
      cwd: repoRoot,
      stdio: "inherit",
      env: process.env,
    });
    if (result.status !== 0) {
      process.exit(result.status ?? 1);
    }
  }
  console.error(
    dryRun
      ? "Dry run complete."
      : `Trusted publisher registered for ${readPublicPackagePaths().length} packages (${repository}, ${workflowFile}).`,
  );
}

main();