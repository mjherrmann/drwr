import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { installErrorListeners, resetErrorListenersForTests } from "./installErrorListeners";
import * as track from "./trackEvent";

describe("installErrorListeners", () => {
  beforeEach(() => {
    resetErrorListenersForTests();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    resetErrorListenersForTests();
  });

  it("tracks uncaught errors", () => {
    const trackSpy = vi.spyOn(track, "trackEvent");
    installErrorListeners();
    installErrorListeners(); // idempotent
    window.dispatchEvent(
      new ErrorEvent("error", { message: "boom", error: new Error("boom") }),
    );
    expect(trackSpy).toHaveBeenCalledWith(
      "app_error",
      expect.objectContaining({
        error_source: "uncaught",
        error_message: "boom",
      }),
    );
  });

  it("tracks unhandledrejection", () => {
    const trackSpy = vi.spyOn(track, "trackEvent");
    installErrorListeners();
    const event = new Event("unhandledrejection") as PromiseRejectionEvent;
    Object.defineProperty(event, "reason", { value: new Error("reject-me") });
    window.dispatchEvent(event);
    expect(trackSpy).toHaveBeenCalledWith(
      "app_error",
      expect.objectContaining({
        error_source: "unhandledrejection",
        error_message: "reject-me",
        error_name: "Error",
      }),
    );
  });
});
