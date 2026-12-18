/**
 * Resolve IndexedDB anonymous user id and attach it to GA4 config.
 */

import { getOrCreateAnonymousUserId } from "@drwr/core";

import { configureGaUserId } from "../ga";
import { trackEvent } from "./trackEvent";

let configurePromise: Promise<void> | null = null;
let userReadyFired = false;

/**
 * Load or create the anonymous user id, update gtag config, fire `user_ready` once.
 * Safe to call multiple times; concurrent callers share one promise.
 */
export function resolveAndConfigureAnonymousUser(options?: {
  readonly dbName?: string;
}): Promise<void> {
  if (configurePromise !== null) {
    return configurePromise;
  }

  configurePromise = (async () => {
    try {
      const userId = await getOrCreateAnonymousUserId(
        options?.dbName !== undefined ? { dbName: options.dbName } : {},
      );
      configureGaUserId(userId);
      if (!userReadyFired) {
        userReadyFired = true;
        trackEvent("user_ready");
      }
    } catch (error) {
      console.warn("Anonymous analytics user id unavailable:", error);
    }
  })();

  return configurePromise;
}

/** Test-only reset for module singleton state. */
export function resetAnonymousUserConfigureStateForTests(): void {
  configurePromise = null;
  userReadyFired = false;
}
