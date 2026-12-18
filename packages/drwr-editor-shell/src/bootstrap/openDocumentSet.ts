/**
 * Persist the set of open document tab ids in localStorage.
 */

import { asDocumentId, type DocumentId } from "@drwr/core";

export const OPEN_DOCUMENT_IDS_KEY = "drwr:openDocumentIds";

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

/** Preserve first-seen order; drop duplicate ids (bad for React tab keys + delete). */
export function dedupeDocumentIds(ids: readonly DocumentId[]): DocumentId[] {
  const seen = new Set<string>();
  const out: DocumentId[] = [];
  for (const id of ids) {
    const key = String(id);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
}

/** Read open document ids from localStorage (invalid JSON → empty). */
export function readOpenDocumentIds(): readonly DocumentId[] {
  const raw = readStorage(OPEN_DOCUMENT_IDS_KEY);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return dedupeDocumentIds(
      parsed
        .filter((id): id is string => typeof id === "string" && id.length > 0)
        .map((id) => asDocumentId(id)),
    );
  } catch {
    return [];
  }
}

/** Persist open document ids to localStorage. */
export function writeOpenDocumentIds(ids: readonly DocumentId[]): void {
  const unique = dedupeDocumentIds(ids);
  writeStorage(OPEN_DOCUMENT_IDS_KEY, JSON.stringify(unique.map((id) => String(id))));
}

/** Write a raw open-set string (tests for corrupt JSON handling). */
export function writeRawOpenDocumentIds(raw: string): void {
  writeStorage(OPEN_DOCUMENT_IDS_KEY, raw);
}

/** Clear the open-set pointer (test helper). */
export function clearOpenDocumentIds(): void {
  removeStorage(OPEN_DOCUMENT_IDS_KEY);
}
