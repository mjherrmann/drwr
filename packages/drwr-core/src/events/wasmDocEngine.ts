/**
 * Doc_Engine WASM loader — shared Sync apply for Event_Processor.
 *
 * Freestanding wasm32 artifact from `@drwr/doc-engine` (`dist/doc_engine.wasm`).
 * Browser builds of `@drwr/core` embed those bytes at package build time — call
 * `initWasmDocEngine()` with no arguments, or pass a URL / `BufferSource`.
 * Node/Vitest can lazy-load via `process.getBuiltinModule` when Sync apply runs
 * without prior init. Otherwise use `setWasmDocEngine` before Sync apply.
 *
 * The active engine is stored on `globalThis` so shell `main.tsx` init and any
 * late callers share one WASM instance. Collaboration_Feature_Artifact must
 * import `@drwr/core` from shell shared modules (not embed a second copy).
 *
 * Intentionally avoids static `node:*` imports so Vite browser bundles of
 * `@drwr/core` consumers succeed.
 */

import { getEmbeddedDocEngineWasmBytes } from "./docEngineWasmBytes";
import type { DiagramDocument } from "../types";
import type { CrdtOp, OpApplyResult, OpError } from "./crdtOps";
import type { EventBatch, SyncEvent } from "./eventBatch";
import { isSyncEvent } from "./eventBatch";

export interface WasmDocEngine {
  loadDocument(doc: DiagramDocument): void;
  applyOps(ops: readonly CrdtOp[]): OpApplyResult;
  setPeerId(peerId: string): void;
  getClock(): number;
  setClock(ts: number): void;
  gcTombstones(cutoffTs: number): void;
  exportDocument(): DiagramDocument;
  destroy(): void;
}

type DocEngineExports = {
  readonly memory: WebAssembly.Memory;
  readonly doc_alloc: (size: number) => number;
  readonly doc_free: (ptr: number, size: number) => void;
  readonly doc_create: () => number;
  readonly doc_destroy: () => void;
  readonly doc_load_json: (ptr: number, len: number) => number;
  readonly doc_apply_ops_json: (ptr: number, len: number) => number;
  readonly doc_set_peer_id: (ptr: number, len: number) => number;
  readonly doc_get_clock: () => bigint;
  readonly doc_set_clock: (ts: bigint) => void;
  readonly doc_gc_tombstones: (cutoff_ts: bigint) => number;
  readonly doc_export_json: () => number;
  readonly doc_export_len: () => number;
  readonly doc_last_error_ptr: () => number;
  readonly doc_last_error_len: () => number;
};

/** Cross-bundle slot — shell + Collaboration_Feature_Artifact must share one engine. */
export const DRWR_WASM_DOC_ENGINE_KEY = "__drwrWasmDocEngine";

type WasmEngineSlot = {
  engine: WasmDocEngine | null;
};

function wasmEngineSlot(): WasmEngineSlot {
  const g = globalThis as Record<string, unknown>;
  const existing = g[DRWR_WASM_DOC_ENGINE_KEY];
  if (
    existing !== null &&
    typeof existing === "object" &&
    "engine" in (existing as object)
  ) {
    return existing as WasmEngineSlot;
  }
  const slot: WasmEngineSlot = { engine: null };
  g[DRWR_WASM_DOC_ENGINE_KEY] = slot;
  return slot;
}

/** Inject a pre-built engine (tests / browser after async init). */
export function setWasmDocEngine(engine: WasmDocEngine | null): void {
  wasmEngineSlot().engine = engine;
}

/** Resolve the shared Sync apply engine (lazy Node default when possible). */
export function getWasmDocEngine(): WasmDocEngine {
  const slot = wasmEngineSlot();
  if (slot.engine !== null) return slot.engine;
  slot.engine = createWasmDocEngineFromBytes(readDefaultWasmBytes());
  return slot.engine;
}

/**
 * Async init for the browser. Omit `source` to use WASM embedded in `@drwr/core`
 * at build time; pass a URL string or bytes to load externally.
 */
export async function initWasmDocEngine(
  source?: BufferSource | string,
): Promise<WasmDocEngine> {
  const bytes = await resolveWasmBytes(source);
  const engine = await createWasmDocEngineFromBytesAsync(bytes);
  wasmEngineSlot().engine = engine;
  return engine;
}

async function resolveWasmBytes(source: BufferSource | string | undefined): Promise<Uint8Array> {
  if (source === undefined) {
    return getEmbeddedDocEngineWasmBytes();
  }
  if (typeof source === "string") {
    return fetchWasmBytes(source);
  }
  return toUint8Array(source);
}

export function createWasmDocEngineFromBytes(wasmBytes: Uint8Array): WasmDocEngine {
  const module = new WebAssembly.Module(wasmBytes);
  const instance = new WebAssembly.Instance(module, {});
  return wrapExports(instance.exports as unknown as DocEngineExports);
}

export async function createWasmDocEngineFromBytesAsync(
  wasmBytes: Uint8Array,
): Promise<WasmDocEngine> {
  const result = await WebAssembly.instantiate(wasmBytes, {});
  return wrapExports(result.instance.exports as unknown as DocEngineExports);
}

/**
 * Serialize Sync patches for Doc_Engine: `{ "events": [ ... ] }`.
 * Structure patches are omitted (WASM rejects unknown kinds).
 */
export function serializeBatch(batch: EventBatch): string {
  const events = batch.patches.filter(isSyncEvent);
  return JSON.stringify({ events });
}

/** Parse wire/WASM Event_Batch JSON into core `{ patches }`. */
export function parseBatch(json: string): EventBatch {
  const parsed: unknown = JSON.parse(json);
  if (Array.isArray(parsed)) {
    return { patches: parsed as SyncEvent[] };
  }
  if (parsed === null || typeof parsed !== "object") {
    throw new Error("parseBatch: expected object or array");
  }
  const record = parsed as { events?: unknown; patches?: unknown };
  if (Array.isArray(record.events)) {
    return { patches: record.events as SyncEvent[] };
  }
  if (Array.isArray(record.patches)) {
    return { patches: record.patches as SyncEvent[] };
  }
  throw new Error("parseBatch: missing events/patches array");
}

function wrapExports(exports: DocEngineExports): WasmDocEngine {
  if (exports.doc_create() !== 0) {
    throw new Error("doc_create failed");
  }
  let loaded = false;

  return {
    loadDocument(doc) {
      writeAndCall(exports, JSON.stringify(doc), (ptr, len) =>
        exports.doc_load_json(ptr, len),
      );
      loaded = true;
    },
    applyOps(ops) {
      ensureLoaded(loaded);
      return applyOpsImpl(exports, ops);
    },
    setPeerId(peerId) {
      writeAndCall(exports, peerId, (ptr, len) =>
        exports.doc_set_peer_id(ptr, len),
      );
    },
    getClock() {
      return Number(exports.doc_get_clock());
    },
    setClock(ts) {
      exports.doc_set_clock(BigInt(ts));
    },
    gcTombstones(cutoffTs) {
      const rc = exports.doc_gc_tombstones(BigInt(cutoffTs));
      if (rc !== 0) {
        throw new Error(mapWasmError(readLastError(exports)));
      }
    },
    exportDocument() {
      ensureLoaded(loaded);
      return readExport(exports);
    },
    destroy() {
      exports.doc_destroy();
      loaded = false;
    },
  };
}

function applyOpsImpl(exports: DocEngineExports, ops: readonly CrdtOp[]): OpApplyResult {
  if (ops.length === 0) {
    return { success: true };
  }
  const encoded = new TextEncoder().encode(JSON.stringify(ops));
  const ptr = exports.doc_alloc(encoded.byteLength);
  if (ptr === 0) {
    throw new Error("doc_alloc failed");
  }
  try {
    new Uint8Array(exports.memory.buffer, ptr, encoded.byteLength).set(encoded);
    const rc = exports.doc_apply_ops_json(ptr, encoded.byteLength);
    if (rc === 0) {
      return { success: true };
    }
    // Partial failure — error buffer contains JSON array of {index, message}
    const errorJson = readLastError(exports);
    if (errorJson === "") {
      return { success: false, errors: [{ index: 0, message: "doc_apply_ops_json failed" }] };
    }
    const errors = JSON.parse(errorJson) as OpError[];
    return { success: false, errors };
  } finally {
    exports.doc_free(ptr, encoded.byteLength);
  }
}

function ensureLoaded(loaded: boolean): void {
  if (!loaded) {
    throw new Error("WasmDocEngine: loadDocument required before apply/export");
  }
}

function writeAndCall(
  exports: DocEngineExports,
  text: string,
  call: (ptr: number, len: number) => number,
): void {
  const encoded = new TextEncoder().encode(text);
  const ptr = exports.doc_alloc(encoded.byteLength);
  if (ptr === 0) {
    throw new Error("doc_alloc failed");
  }
  try {
    new Uint8Array(exports.memory.buffer, ptr, encoded.byteLength).set(encoded);
    const rc = call(ptr, encoded.byteLength);
    if (rc !== 0) {
      throw new Error(mapWasmError(readLastError(exports)));
    }
  } finally {
    exports.doc_free(ptr, encoded.byteLength);
  }
}

function readExport(exports: DocEngineExports): DiagramDocument {
  const ptr = exports.doc_export_json();
  const len = exports.doc_export_len();
  if (ptr === 0 || len === 0) {
    throw new Error(mapWasmError(readLastError(exports)) || "doc_export_json failed");
  }
  const json = new TextDecoder().decode(new Uint8Array(exports.memory.buffer, ptr, len));
  const raw = JSON.parse(json) as Record<string, unknown>;

  // WASM exports nodes/connectors/groups as maps (objects keyed by ID).
  // Convert to arrays for the current DiagramDocument interface until the TS
  // layer migrates to map-based access (Phase 2).
  if (raw.nodes !== null && typeof raw.nodes === "object" && !Array.isArray(raw.nodes)) {
    raw.nodes = Object.values(raw.nodes);
  }
  if (
    raw.connectors !== null &&
    typeof raw.connectors === "object" &&
    !Array.isArray(raw.connectors)
  ) {
    raw.connectors = Object.values(raw.connectors);
  }
  if (raw.groups !== null && typeof raw.groups === "object" && !Array.isArray(raw.groups)) {
    raw.groups = Object.values(raw.groups);
  }

  return raw as unknown as DiagramDocument;
}

function readLastError(exports: DocEngineExports): string {
  const len = exports.doc_last_error_len();
  if (len === 0) return "";
  return new TextDecoder().decode(
    new Uint8Array(exports.memory.buffer, exports.doc_last_error_ptr(), len),
  );
}

/** Map WASM messages toward Event_Processor-style wording for callers/tests. */
function mapWasmError(message: string): string {
  if (message.includes("node not found")) {
    return "applySyncEvent failed: no node with id exists in the document (node not found)";
  }
  if (message.includes("connector not found")) {
    return "applySyncEvent failed: no connector with id exists in the document (connector not found)";
  }
  return message || "doc_engine call failed";
}

/**
 * Sync default load for Node (Vitest / SSR). Uses `process.getBuiltinModule`
 * so this file has no static `node:*` imports (Vite browser-safe).
 */
function readDefaultWasmBytes(): Uint8Array {
  const proc = (globalThis as { process?: ProcessLike }).process;
  if (proc?.versions?.node == null) {
    throw new Error(
      "wasmDocEngine: call initWasmDocEngine() or setWasmDocEngine() before Sync apply in the browser",
    );
  }
  const getBuiltin = proc.getBuiltinModule;
  if (typeof getBuiltin !== "function") {
    throw new Error(
      "wasmDocEngine: Node process.getBuiltinModule required for default WASM load (Node >= 20.16)",
    );
  }
  const fs = getBuiltin("fs") as {
    readFileSync: (path: string) => Uint8Array;
  };
  const path = getBuiltin("path") as {
    join: (...parts: string[]) => string;
    dirname: (p: string) => string;
  };
  const url = getBuiltin("url") as {
    fileURLToPath: (u: string | URL) => string;
  };
  const wasmPath = path.join(
    path.dirname(url.fileURLToPath(import.meta.url)),
    "../../../doc-engine/dist/doc_engine.wasm",
  );
  return new Uint8Array(fs.readFileSync(wasmPath));
}

type ProcessLike = {
  readonly versions?: { readonly node?: string };
  readonly getBuiltinModule?: (id: string) => unknown;
};

async function fetchWasmBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`initWasmDocEngine: failed to fetch ${url} (${response.status})`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

function toUint8Array(source: BufferSource): Uint8Array {
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
}
