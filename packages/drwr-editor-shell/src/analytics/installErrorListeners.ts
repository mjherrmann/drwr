/**
 * Global uncaught / unhandledrejection → app_error product events.
 */

import { trackEvent } from "./trackEvent";

let installed = false;

function messageFromUnknown(value: unknown): { message: string; errorName?: string } {
  if (value instanceof Error) {
    return {
      message: value.message.length > 0 ? value.message : value.name,
      errorName: value.name,
    };
  }
  if (typeof value === "string" && value.length > 0) {
    return { message: value };
  }
  return { message: "Unknown error" };
}

/** Install window listeners once. Listener bodies never throw. */
export function installErrorListeners(): void {
  if (installed || typeof window === "undefined") {
    return;
  }
  installed = true;

  window.addEventListener("error", (event) => {
    try {
      const fromError = messageFromUnknown(event.error ?? event.message);
      trackEvent("app_error", {
        error_source: "uncaught",
        error_message: fromError.message,
        error_name: fromError.errorName,
      });
    } catch {
      // ignore
    }
  });

  window.addEventListener("unhandledrejection", (event) => {
    try {
      const fromReason = messageFromUnknown(event.reason);
      trackEvent("app_error", {
        error_source: "unhandledrejection",
        error_message: fromReason.message,
        error_name: fromReason.errorName,
      });
    } catch {
      // ignore
    }
  });
}

/** Test-only reset. */
export function resetErrorListenersForTests(): void {
  installed = false;
}
