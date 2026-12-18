import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createDrwrLogger,
  isDrwrDebugEnabled,
  resolveModuleMaxRank,
} from "./drwrLog";

function installMemoryLocalStorage(): void {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, String(value));
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    },
  });
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: globalThis,
  });
}

afterEach(() => {
  globalThis.__DRWR_DEBUG__ = undefined;
  globalThis.__DRWR_DEBUG_EVENTS__ = undefined;
  globalThis.__DRWR_DEBUG_COLLAB__ = undefined;
});

describe("createDrwrLogger", () => {
  it("always logs error and warn when modules are disabled", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);

    const log = createDrwrLogger("collab");
    log.error("boom", { code: 1 });
    log.warn("careful");
    log.info("noise");
    log.debug("trace");

    expect(error).toHaveBeenCalledWith("[drwr:collab] boom", { code: 1 });
    expect(warn).toHaveBeenCalledWith("[drwr:collab] careful");
    expect(info).not.toHaveBeenCalled();
    expect(debug).not.toHaveBeenCalled();

    error.mockRestore();
    warn.mockRestore();
    info.mockRestore();
    debug.mockRestore();
  });

  it("enables info/debug when drwr:debug lists the module", () => {
    installMemoryLocalStorage();
    localStorage.setItem("drwr:debug", "collab,events");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);

    createDrwrLogger("collab").info("hello");
    createDrwrLogger("events").debug("trace");
    createDrwrLogger("collab").debug("more");

    expect(info).toHaveBeenCalledWith("[drwr:collab] hello");
    expect(debug).toHaveBeenCalledWith("[drwr:events] trace");
    expect(debug).toHaveBeenCalledWith("[drwr:collab] more");

    info.mockRestore();
    debug.mockRestore();
  });

  it("honors per-module level (info excludes debug)", () => {
    installMemoryLocalStorage();
    localStorage.setItem("drwr:debug-events", "info");
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const debug = vi.spyOn(console, "debug").mockImplementation(() => undefined);

    const log = createDrwrLogger("events");
    log.info("visible");
    log.debug("hidden");

    expect(info).toHaveBeenCalledWith("[drwr:events] visible");
    expect(debug).not.toHaveBeenCalled();

    info.mockRestore();
    debug.mockRestore();
  });

  it("supports __DRWR_DEBUG__ object form", () => {
    globalThis.__DRWR_DEBUG__ = { collab: "debug", events: false };
    expect(isDrwrDebugEnabled("collab")).toBe(true);
    expect(isDrwrDebugEnabled("events")).toBe(false);
    expect(resolveModuleMaxRank("collab")).toBe(3);
  });

  it("keeps legacy per-module globals", () => {
    globalThis.__DRWR_DEBUG_EVENTS__ = true;
    expect(isDrwrDebugEnabled("events")).toBe(true);
    expect(isDrwrDebugEnabled("collab")).toBe(false);
  });
});
