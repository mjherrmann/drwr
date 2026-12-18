/**
 * Shell → collaboration auth providers (no `@drwr/collab` import).
 * Feature artifact reads these during initialize and calls configureCollabAuth.
 */

export type CollabAuthProviders = {
  readonly getAccessToken?: () => Promise<string | null>;
  readonly getOwnerUserId?: () => string | null;
  readonly isSignedIn?: () => boolean;
  readonly beginSignIn?: () => void;
  readonly onAuthFailure?: () => void;
};

let providers: CollabAuthProviders = {};

/** Wire Cognito accessors before collaboration initialize (main/App boot). */
export function setCollabAuthProviders(next: CollabAuthProviders): void {
  providers = next;
}

export function getCollabAuthProviders(): CollabAuthProviders {
  return providers;
}

/** Test helper. */
export function resetCollabAuthProvidersForTests(): void {
  providers = {};
}
