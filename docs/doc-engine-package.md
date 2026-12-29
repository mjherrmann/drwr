## Building from source

Requires Zig **0.16.0+**.

```bash
cd packages/doc-engine
zig build                 # debug
zig build -Doptimize=ReleaseSmall
zig build test
```

Or: `npm run build -w @drwr/doc-engine`, `npm test -w @drwr/doc-engine`.

Stable artifact:

```
dist/doc_engine.wasm
```

`npm run build` copies `zig-out/bin/doc_engine.wasm` into `dist/`.

## Loading WASM bytes (hosts)

### Browser via `@drwr/core`

`@drwr/core` embeds this package’s `dist/doc_engine.wasm` in its npm build. Prefer
`await initWasmDocEngine()` with no arguments.

Optional separate file (Vite):

```ts
import docEngineWasmUrl from "@drwr/doc-engine/doc_engine.wasm?url";
await initWasmDocEngine(docEngineWasmUrl);
```

### Node / tests

Lazy load from disk via `getWasmDocEngine()`, or pass bytes to `setWasmDocEngine` /
`initWasmDocEngine`.

### Durable Lambda

Package `doc_engine.wasm` as a Lambda asset (`lambda.Code.fromAsset` on `dist/`). Load with
`fs.readFileSync` + `WebAssembly.instantiate`. Use `doc_alloc` / `doc_free` before
`doc_load_json` / `doc_apply_ops_json`.

## Export symbols

| Symbol | Signature | Notes |
|--------|-----------|--------|
| `doc_alloc` | `(size: usize) -> [*]u8?` | Host input buffer |
| `doc_free` | `(ptr: [*]u8?, size: usize) -> void` | Free `doc_alloc` buffer |
| `doc_create` | `() -> i32` | `0` ok; creates/replaces engine |
| `doc_destroy` | `() -> void` | |
| `doc_load_json` | `(ptr, len) -> i32` | `0` ok, `-1` error |
| `doc_apply_ops_json` | `(ptr, len) -> i32` | `0` all ok, negative = error count (partial success) |
| `doc_set_peer_id` | `(ptr, len) -> i32` | `0` ok, `-1` error |
| `doc_get_clock` | `() -> u64` | Current Lamport value |
| `doc_set_clock` | `(ts: u64) -> void` | Restore clock on reload |
| `doc_gc_tombstones` | `(cutoff_ts: u64) -> i32` | `0` ok, `-1` error |
| `doc_undo` | `() -> i32` | `0` ok, `-1` nothing to undo |
| `doc_redo` | `() -> i32` | `0` ok, `-1` nothing to redo |
| `doc_export_json` | `() -> i32` | Pointer to UTF-8 JSON, or `0` on error |
| `doc_export_len` | `() -> usize` | Length of last successful export |
| `doc_last_error_ptr` | `() -> [*]const u8` | |
| `doc_last_error_len` | `() -> usize` | |

Locked document ops: `doc_create`, `doc_destroy`, `doc_load_json`,
`doc_apply_ops_json`, `doc_export_json`, `doc_last_error_ptr`, `doc_last_error_len`.
`doc_alloc` / `doc_free` / `doc_export_len` are host interop helpers.

## Event batch JSON

```json
{
  "events": [
    { "type": "node:moved", "bus": { "nodeId": "…", "newBounds": { "x": 1, "y": 2, "width": 20, "height": 20 } } }
  ]
}
```

Event shapes match `@drwr/core` Sync_Event payloads (node/connector enrichment on add/style).
Unknown kinds reject the whole batch; the document is unchanged.