#!/usr/bin/env node
/**
 * ONE-TIME: register npm trusted publishers for GitHub Actions (ci.yml) on every
 * package in PUBLIC_PACKAGES.txt.
 *
 * Uses a repo-local session file (`.npm-trust-userconfig`, gitignored) so your global
 * ~/.npmrc automation token does not block trust (E403 / bypass-2FA).
 *
 *   node scripts/one-time/npm-trust-login.mjs
 *   node scripts/one-time/register-npm-trusted-publishers.mjs --dry-run
 *   node scripts/one-time/register-npm-trusted-publishers.mjs
 *
 * npm CLI 11.15.0+ required. Optional env:
 *   NPM_TRUST_REPOSITORY=owner/repo  NPM_TRUST_WORKFLOW=ci.yml
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readPublicPackagePaths } from "../public-package-manifest.mjs";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TRUST_USERCONFIG = join(repoRoot, ".npm-trust-userconfig");
const TRUST_PROJECTCONFIG = join(repoRoot, ".npm-trust-projectconfig");
const DEFAULT_REPOSITORY = "mjherrmann/drwr";
const DEFAULT_WORKFLOW = "ci.yml";

function readPackageName(relDir) {
  const pkg = JSON.parse(readFileSync(join(repoRoot, relDir, "package.json"), "utf8"));
  if (typeof pkg.name !== "string") {
    throw new Error(`Missing name in ${relDir}/package.json`);
  }
  return pkg.name;
}

/** npm config isolated from ~/.npmrc and repo .npmrc (token / empty _authToken). */
function npmTrustEnv() {
  writeFileSync(TRUST_PROJECTCONFIG, "");
  const env = { ...process.env };
  delete env.NPM_TOKEN;
  delete env.NODE_AUTH_TOKEN;
  env.NPM_CONFIG_USERCONFIG = TRUST_USERCONFIG;
  env.NPM_CONFIG_PROJECTCONFIG = TRUST_PROJECTCONFIG;
  return env;
}

function loginCommand() {
  return `node scripts/one-time/npm-trust-login.mjs`;
}

/**
 * This script does not write .npm-trust-userconfig. A common mistake is copying
 * direnv NPM_TOKEN (automation GAT) into that file — whoami works, trust returns E403.
 */
function assertTrustSessionIsNotAutomationToken() {
  const raw = readFileSync(TRUST_USERCONFIG, "utf8");
  const match = raw.match(/:_authToken=(\S+)/);
  if (!match) return;
  const onDisk = match[1];
  const fromEnv = process.env.NPM_TOKEN || process.env.NODE_AUTH_TOKEN;
  if (fromEnv && onDisk === fromEnv) {
    console.error(
      ".npm-trust-userconfig matches NPM_TOKEN in this shell — that is your publish token,\n" +
        "not a browser login session. This script never writes that file.\n\n" +
        "  direnv deny    # or unset NPM_TOKEN NODE_AUTH_TOKEN\n" +
        `  ${loginCommand()}\n\n` +
        "Then re-run once to register all PUBLIC_PACKAGES.txt entries.\n",
    );
    process.exit(1);
  }
}

function assertNpmTrustPrerequisites(dryRun) {
  const ver = spawnSync("npm", ["--version"], { encoding: "utf8" });
  const version = ver.stdout?.trim() ?? "";
  const majorMinor = version.split(".").map(Number);
  if (majorMinor[0] < 11 || (majorMinor[0] === 11 && (majorMinor[1] ?? 0) < 15)) {
    console.error(
      `npm ${version} is too old for "npm trust github". Install npm 11.15.0+ (npm install -g npm@^11.15.0).`,
    );
    process.exit(1);
  }

  if (process.env.NPM_TOKEN || process.env.NODE_AUTH_TOKEN) {
    console.error(
      "Unset NPM_TOKEN and NODE_AUTH_TOKEN in this shell.\n" +
        "This script uses .npm-trust-userconfig only (not your global ~/.npmrc token).",
    );
    process.exit(1);
  }

  if (!existsSync(TRUST_USERCONFIG)) {
    console.error(
      "No .npm-trust-userconfig session yet.\n\n" +
        "This script does not create credentials. Do NOT paste NPM_TOKEN / npmjs Access Tokens\n" +
        "into .npm-trust-userconfig. Use isolated browser login:\n\n" +
        `  direnv deny   # if .envrc.local sets NPM_TOKEN\n` +
        `  ${loginCommand()}\n\n` +
        "Then re-run this script. Delete .npm-trust-userconfig when finished.\n",
    );
    process.exit(1);
  }

  assertTrustSessionIsNotAutomationToken();

  if (dryRun) return;

  const whoami = spawnSync("npm", ["whoami", "--registry=https://registry.npmjs.org"], {
    cwd: repoRoot,
    encoding: "utf8",
    env: npmTrustEnv(),
  });
  if (whoami.status !== 0) {
    console.error((whoami.stderr || whoami.stdout || "").trim() || "Not logged in.");
    console.error(`\nRe-run:\n  ${loginCommand()}\n`);
    process.exit(1);
  }
  console.error(`npm whoami (trust session): ${whoami.stdout.trim()}`);
}

function printE403Help() {
  console.error(
    "\nnpm trust github failed with E403.\n" +
      "Common causes: publish automation token in .npm-trust-userconfig (same as direnv NPM_TOKEN),\n" +
      "or missing permission on @drwr packages. Fix:\n" +
      `  direnv deny && rm -f .npm-trust-userconfig\n` +
      `  ${loginCommand()}\n` +
      "  (browser login only — never paste npmjs Access Tokens / NPM_TOKEN into that file)\n" +
      "  node scripts/one-time/register-npm-trusted-publishers.mjs\n" +
      "Enter authenticator OTP if npm prompts. Account 2FA must be enabled on npmjs.com.\n" +
      "\nUI fallback (same result): npmjs.com → @drwr/doc-engine → Settings → Trusted Publisher →\n" +
      "  GitHub Actions, repository mjherrmann/drwr, workflow file ci.yml, allow publish.\n",
  );
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const repository = process.env.NPM_TRUST_REPOSITORY ?? DEFAULT_REPOSITORY;
  const workflowFile = process.env.NPM_TRUST_WORKFLOW ?? DEFAULT_WORKFLOW;

  assertNpmTrustPrerequisites(dryRun);

  const packageNames = readPublicPackagePaths().map(readPackageName);
  const env = npmTrustEnv();

  for (const name of packageNames) {
    const args = [
      "trust",
      "github",
      name,
      "--repository",
      repository,
      "--file",
      workflowFile,
      "--allow-publish",
    ];
    if (dryRun) args.push("--dry-run");
    if (process.argv.includes("-y") || process.argv.includes("--yes")) {
      args.push("-y");
    }
    console.error(`> npm ${args.join(" ")}`);
    const result = spawnSync("npm", args, {
      cwd: repoRoot,
      stdio: "inherit",
      env,
    });
    if (result.status !== 0) {
      printE403Help();
      process.exit(result.status ?? 1);
    }
  }

  console.error(
    dryRun
      ? `Dry run complete (${packageNames.length} packages).`
      : `Done — trusted publishers for ${packageNames.length} packages (${repository}, ${workflowFile}).`,
  );
  console.error("You can delete .npm-trust-userconfig when finished.\n");
}

main();