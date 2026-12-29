import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * npm 11+ auth for registry.npmjs.org without touching ~/.npmrc or a repo .npmrc.
 * Pass NPM_TOKEN only in the environment for one-off local CLI (trust, publish).
 *
 * @param {string | undefined} token
 * @param {NodeJS.ProcessEnv} [baseEnv]
 */
export function createNpmAuthEnv(token, baseEnv = process.env) {
  if (!token) {
    return { env: baseEnv, dispose: () => {} };
  }
  const dir = mkdtempSync(join(tmpdir(), "drwr-npm-auth-"));
  const userconfig = join(dir, "npmrc");
  writeFileSync(
    userconfig,
    [
      "@drwr:registry=https://registry.npmjs.org/",
      `//registry.npmjs.org/:_authToken=${token}`,
      "",
    ].join("\n"),
  );
  return {
    env: { ...baseEnv, NPM_CONFIG_USERCONFIG: userconfig },
    dispose: () => rmSync(dir, { recursive: true, force: true }),
  };
}