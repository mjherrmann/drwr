import { afterEach, describe, expect, it, vi } from "vitest";

import type { PluginInstallRecord } from "@drwr/core";

import {
  isPluginInitialized,
  markPluginInitialized,
  resetPluginRuntimeForTests,
} from "./pluginRuntime";
import {
  restoreInstalledPlugins,
  setPluginEnabled,
  tryInstallPlugin,
  uninstallPlugin,
} from "./pluginLoader";

describe("pluginLoader", () => {
  afterEach(() => {
    resetPluginRuntimeForTests();
  });

  it("rejects ill-formed URL without persist or fetch", async () => {
    const putPluginInstall = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn();
    const result = await tryInstallPlugin("http://evil.example/p.js", undefined, {
      putPluginInstall,
      fetchAndImportPlugin,
    });
    expect(result).toEqual({ ok: false, reason: "invalid_input" });
    expect(putPluginInstall).not.toHaveBeenCalled();
    expect(fetchAndImportPlugin).not.toHaveBeenCalled();
  });

  it("persists and initializes on success", async () => {
    const putPluginInstall = vi.fn(async () => undefined);
    const initialize = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => ({ initialize }));

    const result = await tryInstallPlugin(
      "https://cdn.example/p.js",
      undefined,
      { putPluginInstall, fetchAndImportPlugin },
    );

    expect(result).toEqual({ ok: true, url: "https://cdn.example/p.js" });
    expect(putPluginInstall).toHaveBeenCalledWith({
      url: "https://cdn.example/p.js",
    });
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUrl: "https://cdn.example/p.js" }),
    );
    expect(isPluginInitialized("https://cdn.example/p.js")).toBe(true);

    // Idempotent second install
    await tryInstallPlugin("https://cdn.example/p.js", undefined, {
      putPluginInstall,
      fetchAndImportPlugin,
    });
    expect(fetchAndImportPlugin).toHaveBeenCalledTimes(1);
  });

  it("returns load_failed when fetch throws after persist", async () => {
    const putPluginInstall = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => {
      throw new Error("network");
    });
    const result = await tryInstallPlugin("https://cdn.example/p.js", undefined, {
      putPluginInstall,
      fetchAndImportPlugin,
    });
    expect(result).toEqual({ ok: false, reason: "load_failed" });
    expect(putPluginInstall).toHaveBeenCalledTimes(1);
    expect(isPluginInitialized("https://cdn.example/p.js")).toBe(false);
  });

  it("skips persist for S3 presigned URLs and when persistInstall is false", async () => {
    const putPluginInstall = vi.fn(async () => undefined);
    const initialize = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => ({ initialize }));
    const presigned =
      "https://bucket.s3.amazonaws.com/features/collaboration.js?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef";

    const ephemeral = await tryInstallPlugin(presigned, undefined, {
      putPluginInstall,
      fetchAndImportPlugin,
    });
    expect(ephemeral.ok).toBe(true);
    expect(putPluginInstall).not.toHaveBeenCalled();

    const noPersist = await tryInstallPlugin(
      "https://cdn.example/ephemeral-path.js",
      undefined,
      { putPluginInstall, fetchAndImportPlugin, persistInstall: false },
    );
    expect(noPersist.ok).toBe(true);
    expect(putPluginInstall).not.toHaveBeenCalled();
  });

  it("restoreInstalledPlugins drops and skips expired S3 presigns", async () => {
    const stale =
      "https://bucket.s3.amazonaws.com/features/collaboration.js?X-Amz-Signature=stale";
    const records: PluginInstallRecord[] = [
      { url: stale },
      { url: "https://cdn.example/ok.js" },
    ];
    const listPluginInstalls = vi.fn(async () => records);
    const removePluginInstall = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => ({
      initialize: vi.fn(async () => undefined),
    }));

    await restoreInstalledPlugins({
      listPluginInstalls,
      removePluginInstall,
      fetchAndImportPlugin,
    });

    expect(removePluginInstall).toHaveBeenCalledWith(stale);
    expect(fetchAndImportPlugin).toHaveBeenCalledTimes(1);
    expect(fetchAndImportPlugin).toHaveBeenCalledWith(
      "https://cdn.example/ok.js",
      undefined,
    );
  });

  it("restoreInstalledPlugins loads each record", async () => {
    const records: PluginInstallRecord[] = [
      { url: "https://cdn.example/a.js" },
      { url: "https://cdn.example/b.js", integrity: "sha256-AAAA" },
    ];
    const listPluginInstalls = vi.fn(async () => records);
    const initialize = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => ({ initialize }));

    await restoreInstalledPlugins({ listPluginInstalls, fetchAndImportPlugin });

    expect(fetchAndImportPlugin).toHaveBeenCalledTimes(2);
    expect(isPluginInitialized("https://cdn.example/a.js")).toBe(true);
    expect(isPluginInitialized("https://cdn.example/b.js")).toBe(true);
  });

  it("restoreInstalledPlugins skips disabled installs", async () => {
    const records: PluginInstallRecord[] = [
      { url: "https://cdn.example/on.js" },
      { url: "https://cdn.example/off.js", enabled: false },
    ];
    const listPluginInstalls = vi.fn(async () => records);
    const fetchAndImportPlugin = vi.fn(async () => ({
      initialize: vi.fn(async () => undefined),
    }));

    await restoreInstalledPlugins({ listPluginInstalls, fetchAndImportPlugin });

    expect(fetchAndImportPlugin).toHaveBeenCalledTimes(1);
    expect(fetchAndImportPlugin).toHaveBeenCalledWith(
      "https://cdn.example/on.js",
      undefined,
    );
    expect(isPluginInitialized("https://cdn.example/off.js")).toBe(false);
  });

  it("setPluginEnabled disables and requests reload when applied", async () => {
    markPluginInitialized("https://cdn.example/p.js");
    const putPluginInstall = vi.fn(async () => undefined);
    const getPluginInstall = vi.fn(async () => ({
      url: "https://cdn.example/p.js",
      integrity: "sha256-AAAA",
    }));

    const result = await setPluginEnabled("https://cdn.example/p.js", false, {
      putPluginInstall,
      getPluginInstall,
    });

    expect(result).toEqual({ ok: true, needsReload: true });
    expect(putPluginInstall).toHaveBeenCalledWith({
      url: "https://cdn.example/p.js",
      integrity: "sha256-AAAA",
      enabled: false,
    });
    expect(isPluginInitialized("https://cdn.example/p.js")).toBe(false);
  });

  it("setPluginEnabled re-initializes when turning on", async () => {
    const putPluginInstall = vi.fn(async () => undefined);
    const getPluginInstall = vi.fn(async () => ({
      url: "https://cdn.example/p.js",
      enabled: false,
    }));
    const initialize = vi.fn(async () => undefined);
    const fetchAndImportPlugin = vi.fn(async () => ({ initialize }));

    const result = await setPluginEnabled("https://cdn.example/p.js", true, {
      putPluginInstall,
      getPluginInstall,
      fetchAndImportPlugin,
    });

    expect(result).toEqual({ ok: true, needsReload: false });
    expect(putPluginInstall).toHaveBeenCalledWith({
      url: "https://cdn.example/p.js",
    });
    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({ sourceUrl: "https://cdn.example/p.js" }),
    );
    expect(isPluginInitialized("https://cdn.example/p.js")).toBe(true);
  });

  it("setPluginEnabled returns not_found when missing", async () => {
    const result = await setPluginEnabled("https://cdn.example/missing.js", true, {
      getPluginInstall: async () => null,
      putPluginInstall: vi.fn(async () => undefined),
    });
    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("uninstallPlugin removes persist and clears runtime", async () => {
    markPluginInitialized("https://cdn.example/p.js");
    const removePluginInstall = vi.fn(async () => undefined);
    await uninstallPlugin("https://cdn.example/p.js", { removePluginInstall });
    expect(removePluginInstall).toHaveBeenCalledWith("https://cdn.example/p.js");
    expect(isPluginInitialized("https://cdn.example/p.js")).toBe(false);
  });
});
