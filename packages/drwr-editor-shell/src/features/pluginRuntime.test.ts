import { afterEach, describe, expect, it } from "vitest";

import {
  clearPluginInitialized,
  isPluginInitialized,
  markPluginInitialized,
  resetPluginRuntimeForTests,
} from "./pluginRuntime";

describe("pluginRuntime", () => {
  afterEach(() => {
    resetPluginRuntimeForTests();
  });

  it("tracks initialized URLs", () => {
    expect(isPluginInitialized("https://a.example/p.js")).toBe(false);
    markPluginInitialized("https://a.example/p.js");
    expect(isPluginInitialized("https://a.example/p.js")).toBe(true);
    expect(isPluginInitialized("https://b.example/p.js")).toBe(false);
    clearPluginInitialized("https://a.example/p.js");
    expect(isPluginInitialized("https://a.example/p.js")).toBe(false);
  });
});
