/**
 * Shared Vitest setup for the public SDK monorepo — jsdom shims for browser APIs.
 */
import { vi } from "vitest";

/**
 * Node 25+ may define a non-functional `globalThis.localStorage` (`{}` without
 * getItem) that also replaces jsdom's Storage. Install a Map-backed shim when
 * the current object is unusable so persistence-related tests work.
 */
function installLocalStorageShimIfNeeded(): void {
  const current =
    typeof globalThis !== "undefined" ? globalThis.localStorage : undefined;
  const usable =
    typeof current === "object" &&
    current !== null &&
    typeof (current as Storage).getItem === "function" &&
    typeof (current as Storage).setItem === "function" &&
    typeof (current as Storage).removeItem === "function";
  if (usable) return;

  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    enumerable: true,
    value: storage,
    writable: true,
  });
  if (typeof window !== "undefined") {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      enumerable: true,
      value: storage,
      writable: true,
    });
  }
}

installLocalStorageShimIfNeeded();

// jsdom does not implement HTMLCanvasElement.getContext without the native `canvas` package.
if (typeof HTMLCanvasElement !== "undefined") {
  HTMLCanvasElement.prototype.getContext = vi.fn(function (this: HTMLCanvasElement) {
    return {
      font: "",
      textBaseline: "alphabetic",
      measureText: vi.fn(() => ({
        width: 0,
        actualBoundingBoxAscent: 0,
        actualBoundingBoxDescent: 0,
      })),
    };
  }) as unknown as typeof HTMLCanvasElement.prototype.getContext;
}