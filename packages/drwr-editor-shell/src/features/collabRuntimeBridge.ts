/**
 * Shell → collaboration runtime URL overrides (no `@drwr/collab` import).
 * Feature artifact reads these during initialize and calls configureCollabRuntime.
 * Owner identity is not bridged here — Auth_Client JWT / mock sub only.
 */

export type CollabRuntimeBridgeOverrides = {
  readonly collabSignalingUrl?: string;
  readonly diagramCrudUrl?: string;
};

let overrides: CollabRuntimeBridgeOverrides = {};

/** Wire config.json-derived URL overrides before collaboration initialize. */
export function setCollabRuntimeOverrides(
  next: CollabRuntimeBridgeOverrides,
): void {
  overrides = next;
}

export function getCollabRuntimeOverrides(): CollabRuntimeBridgeOverrides {
  return overrides;
}

/** Test helper. */
export function resetCollabRuntimeOverridesForTests(): void {
  overrides = {};
}
