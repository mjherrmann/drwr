/**
 * Property 8: Processor module isolation — no browser / IndexedDB / React imports
 * in the pure Event_Processor module set.
 */

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const EVENTS_DIR = dirname(fileURLToPath(import.meta.url));

/** Pure processor surface (design WASM readiness / Property 8). */
const PROCESSOR_FILES = [
  "eventBatch.ts",
  "eventProcessor.ts",
  "eventPatches.ts",
  "syncEventSet.ts",
] as const;

const DENY_IMPORT = [
  /from\s+["']react(?:\/|$|["'])/,
  /from\s+["']react-dom/,
  /from\s+["'][^"']*indexeddb[^"']*["']/i,
  /from\s+["']fake-indexeddb/,
];

const DENY_GLOBALS = [/\bindexedDB\b/, /\bwindow\./, /\bdocument\./];

describe("Property 8: Processor module isolation", () => {
  it("processor files exist and avoid browser/React/IndexedDB imports", () => {
    const present = new Set(readdirSync(EVENTS_DIR));
    for (const name of PROCESSOR_FILES) {
      expect(present.has(name), `missing ${name}`).toBe(true);
      const source = readFileSync(join(EVENTS_DIR, name), "utf8");
      for (const pattern of DENY_IMPORT) {
        expect(source, `${name} matched ${pattern}`).not.toMatch(pattern);
      }
      for (const pattern of DENY_GLOBALS) {
        expect(source, `${name} matched ${pattern}`).not.toMatch(pattern);
      }
    }
  });
});
