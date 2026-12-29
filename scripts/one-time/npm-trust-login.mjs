#!/usr/bin/env node
/**
 * Browser login for npm trust setup only — writes `.npm-trust-userconfig` (gitignored).
 *
 * Unsets automation tokens so direnv NPM_TOKEN is not confused with a trust session.
 * The register script never creates credentials; only this command (or manual login
 * with the same env isolation) should populate `.npm-trust-userconfig`.
 *
 *   node scripts/one-time/npm-trust-login.mjs
 *   node scripts/one-time/register-npm-trusted-publishers.mjs --dry-run
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TRUST_USERCONFIG = join(repoRoot, ".npm-trust-userconfig");
const TRUST_PROJECTCONFIG = join(repoRoot, ".npm-trust-projectconfig");

function trustLoginEnv() {
  writeFileSync(TRUST_PROJECTCONFIG, "");
  const env = { ...process.env };
  delete env.NPM_TOKEN;
  delete env.NODE_AUTH_TOKEN;
  env.NPM_CONFIG_USERCONFIG = TRUST_USERCONFIG;
  env.NPM_CONFIG_PROJECTCONFIG = TRUST_PROJECTCONFIG;
  return env;
}

function main() {
  if (process.env.NPM_TOKEN || process.env.NODE_AUTH_TOKEN) {
    console.error(
      "NPM_TOKEN / NODE_AUTH_TOKEN are set in this shell (often from direnv .envrc.local).\n" +
        "Trust setup must use a browser session, not your publish automation token.\n\n" +
        "  direnv deny   # or: unset NPM_TOKEN NODE_AUTH_TOKEN\n" +
        "  node scripts/one-time/npm-trust-login.mjs\n",
    );
    process.exit(1);
  }

  if (existsSync(TRUST_USERCONFIG)) {
    unlinkSync(TRUST_USERCONFIG);
  }

  console.error(
    "Opening npm web login; credentials go only to .npm-trust-userconfig\n" +
      "(not your global ~/.npmrc). Finish 2FA in the browser.\n",
  );

  const result = spawnSync(
    "npm",
    ["login", "--auth-type=web", "--registry=https://registry.npmjs.org"],
    {
      cwd: repoRoot,
      stdio: "inherit",
      env: trustLoginEnv(),
    },
  );

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  const whoami = spawnSync("npm", ["whoami", "--registry=https://registry.npmjs.org"], {
    cwd: repoRoot,
    encoding: "utf8",
    env: trustLoginEnv(),
  });
  if (whoami.status !== 0) {
    console.error((whoami.stderr || whoami.stdout || "").trim() || "whoami failed after login.");
    process.exit(1);
  }
  console.error(`\nLogged in as ${whoami.stdout.trim()} (trust session).`);
  console.error("Next:\n  node scripts/one-time/register-npm-trusted-publishers.mjs --dry-run\n");
}

main();