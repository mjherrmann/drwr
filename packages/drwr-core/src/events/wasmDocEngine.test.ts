/**
 * WASM engine slot must be global so blob-bundled @drwr/core shares shell init.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  DRWR_WASM_DOC_ENGINE_KEY,
  createWasmDocEngineFromBytes,
  getWasmDocEngine,
  initWasmDocEngine,
  setWasmDocEngine,
} from "./wasmDocEngine";

const wasmPath = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../doc-engine/dist/doc_engine.wasm",
);

describe("wasmDocEngine global slot", () => {
  afterEach(() => {
    setWasmDocEngine(null);
    delete (globalThis as Record<string, unknown>)[DRWR_WASM_DOC_ENGINE_KEY];
  });

  it("initWasmDocEngine() without source uses embedded wasm bytes", async () => {
    await initWasmDocEngine();
    expect(getWasmDocEngine().destroy).toBeTypeOf("function");
    getWasmDocEngine().destroy();
  });

  it("setWasmDocEngine is visible via getWasmDocEngine across the global slot", () => {
    const bytes = new Uint8Array(readFileSync(wasmPath));
    const engine = createWasmDocEngineFromBytes(bytes);
    setWasmDocEngine(engine);

    // Simulate a second bundle reading only globalThis (fresh module-local null).
    const slot = (globalThis as Record<string, unknown>)[DRWR_WASM_DOC_ENGINE_KEY] as {
      engine: unknown;
    };
    expect(slot.engine).toBe(engine);
    expect(getWasmDocEngine()).toBe(engine);
  });
});
