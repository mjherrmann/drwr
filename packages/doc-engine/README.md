# `@drwr/doc-engine`

Zig **0.16** `wasm32-freestanding` **Doc_Engine** — one Sync apply implementation for
`@drwr/core` (browser) and the durable collaboration Lambda.

## Build

Requires Zig **0.16.0+**.

```bash
cd packages/doc-engine
zig build                 # debug
zig build -Doptimize=ReleaseSmall
zig build test
```

Or via workspace scripts: `npm run build -w @drwr/doc-engine`, `npm test -w @drwr/doc-engine`.

Stable artifact path (copied on install):

```
packages/doc-engine/dist/doc_engine.wasm
```

Also emitted under `zig-out/bin/doc_engine.wasm`. Package `npm run build` copies
the binary to `dist/` (outside Zig install tracking so `zig build test` does not
remove it).

## How consumers load the bytes

### `@drwr/core`

At build time, copy or URL-import `dist/doc_engine.wasm` into the package asset graph
(e.g. Vite `?url` import from a path relative to `packages/drwr-core`, or a build step
that copies into `packages/drwr-core/dist/`). Runtime loader (`wasmDocEngine.ts`) should
`WebAssembly.instantiate` / `instantiateStreaming` the bytes, then call the ABI below.

### Durable Lambda (`infra/collab-signaling/lambda/durable/`)

Package `doc_engine.wasm` as a Lambda asset (CDK `lambda.Code.fromAsset` on
`packages/doc-engine/dist`, or copy into the durable function bundle). Node host loads
via `fs.readFileSync` + `WebAssembly.instantiate`. Use `doc_alloc` / `doc_free` to stage
UTF-8 JSON into WASM linear memory before `doc_load_json` / `doc_apply_ops_json`.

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
