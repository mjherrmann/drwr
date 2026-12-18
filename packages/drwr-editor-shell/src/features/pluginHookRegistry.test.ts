import { afterEach, describe, expect, it, vi } from "vitest";

import {
  deregisterHooks,
  pluginHooks,
  registerHooks,
  resetHooksForTests,
} from "./pluginHookRegistry";

describe("pluginHookRegistry", () => {
  afterEach(() => {
    resetHooksForTests();
  });

  it("all slots callable with no-op behavior before any registration", async () => {
    expect(pluginHooks.showToast("hello")).toBeUndefined();
    expect(pluginHooks.getEngine()).toBeNull();
    await expect(pluginHooks.onDocumentActivated()).resolves.toBeUndefined();
    expect(pluginHooks.isCollabLiveConnected()).toBe(false);
    expect(pluginHooks.getCollabSessionToken()).toBeNull();
    await expect(pluginHooks.deleteRemoteDiagram("o", "d")).resolves.toEqual({
      proceed: true,
    });
    await expect(pluginHooks.listRemoteOwnerLibrary()).resolves.toEqual([]);
    await expect(pluginHooks.ensureRemoteOwnerDiagram("d")).resolves.toBeUndefined();
  });

  it("registerHooks replaces slot implementation immediately", () => {
    const toast = vi.fn();
    registerHooks({ showToast: toast });

    pluginHooks.showToast("hi");
    expect(toast).toHaveBeenCalledWith("hi");
  });

  it("last-write-wins when registering same slot twice", () => {
    const first = vi.fn();
    const second = vi.fn();
    registerHooks({ showToast: first });
    registerHooks({ showToast: second });

    pluginHooks.showToast("msg");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith("msg");
  });

  it("registerHooks({}) leaves all slots unchanged", () => {
    const toast = vi.fn();
    registerHooks({ showToast: toast });
    registerHooks({});

    pluginHooks.showToast("still works");
    expect(toast).toHaveBeenCalledWith("still works");
  });

  it("registerHooks({ showToast: undefined }) skips that slot", () => {
    const toast = vi.fn();
    registerHooks({ showToast: toast });
    // Simulates runtime scenario where a partial record has an undefined value
    registerHooks({ showToast: undefined } as unknown as Parameters<typeof registerHooks>[0]);

    pluginHooks.showToast("kept");
    expect(toast).toHaveBeenCalledWith("kept");
  });

  it("deregisterHooks('showToast') reverts to no-op", () => {
    const toast = vi.fn();
    registerHooks({ showToast: toast });
    deregisterHooks("showToast");

    pluginHooks.showToast("gone");
    expect(toast).not.toHaveBeenCalled();
  });

  it("resetHooksForTests reverts all slots", () => {
    const toast = vi.fn();
    const engine = vi.fn(() => ({ fake: true }) as never);
    registerHooks({ showToast: toast, getEngine: engine });
    resetHooksForTests();

    pluginHooks.showToast("noop");
    expect(toast).not.toHaveBeenCalled();
    expect(pluginHooks.getEngine()).toBeNull();
  });

  it("error thrown by implementation propagates to caller", () => {
    registerHooks({
      showToast: () => {
        throw new Error("boom");
      },
    });

    expect(() => pluginHooks.showToast("x")).toThrow("boom");
  });

  it("rejected promise from onDocumentActivated propagates", async () => {
    registerHooks({
      onDocumentActivated: () => Promise.reject(new Error("async boom")),
    });

    await expect(pluginHooks.onDocumentActivated()).rejects.toThrow("async boom");
  });
});
