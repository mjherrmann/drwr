/**
 * Shell-safe pub/sub so locked-join (or other chrome) can request opening Settings.
 */

const listeners = new Set<() => void>();

export function requestOpenSettings(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch (error) {
      console.error("[drwr] settings focus listener threw:", error);
    }
  }
}

export function subscribeOpenSettingsRequest(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}