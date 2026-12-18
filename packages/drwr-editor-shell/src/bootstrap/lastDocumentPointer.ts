import { asDocumentId, type DocumentId } from "@drwr/core";

const KEY = "drwr:lastDocumentId";
const memoryFallback = new Map<string, string>();

function readStorage(key: string): string | null {
  try {
    const value = localStorage.getItem(key);
    if (value !== null) {
      return value;
    }
  } catch {
    // Fall through to in-memory store.
  }
  return memoryFallback.get(key) ?? null;
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
    if (localStorage.getItem(key) === value) {
      memoryFallback.delete(key);
      return;
    }
  } catch {
    // Fall through to in-memory store.
  }
  memoryFallback.set(key, value);
}

function removeStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage failures.
  }
  memoryFallback.delete(key);
}

/** Read the last-active document id from localStorage, or null if unset. */
export function readLastDocumentId(): DocumentId | null {
  const value = readStorage(KEY);
  return value === null ? null : asDocumentId(value);
}

/** Persist the last-active document id to localStorage. */
export function writeLastDocumentId(id: DocumentId): void {
  writeStorage(KEY, id);
}

/** Clear the pointer (test helper). */
export function clearLastDocumentId(): void {
  removeStorage(KEY);
}
