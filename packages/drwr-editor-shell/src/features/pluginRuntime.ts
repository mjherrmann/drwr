/**
 * In-memory Plugin_Runtime flags for initialized install URLs.
 * Main-bundle safe: never imports plugin artifact modules.
 */

const initialized = new Set<string>();
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.error("[drwr] pluginRuntime listener threw:", error);
    }
  }
}

export function markPluginInitialized(url: string): void {
  initialized.add(url);
  notify();
}

export function isPluginInitialized(url: string): boolean {
  return initialized.has(url);
}

export function clearPluginInitialized(url: string): void {
  initialized.delete(url);
  notify();
}

export function listInitializedPluginUrls(): readonly string[] {
  return [...initialized];
}

/** Subscribe to init-flag changes (Settings list / locked-join chrome). */
export function subscribePluginRuntime(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Clears runtime flags between unit tests. */
export function resetPluginRuntimeForTests(): void {
  initialized.clear();
  notify();
}
