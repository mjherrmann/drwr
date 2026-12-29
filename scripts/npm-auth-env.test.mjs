import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { createNpmAuthEnv } from "./npm-auth-env.mjs";

describe("createNpmAuthEnv", () => {
  it("passes through env when token is missing", () => {
    const base = { FOO: "bar" };
    const { env, dispose } = createNpmAuthEnv(undefined, base);
    assert.equal(env, base);
    dispose();
  });

  it("writes an isolated userconfig when token is set", () => {
    const { env, dispose } = createNpmAuthEnv("sekret");
    try {
      assert.ok(env.NPM_CONFIG_USERCONFIG);
      const text = readFileSync(env.NPM_CONFIG_USERCONFIG, "utf8");
      assert.match(text, /@drwr:registry=https:\/\/registry\.npmjs\.org\//);
      assert.match(text, /:_authToken=sekret/);
    } finally {
      dispose();
    }
  });
});