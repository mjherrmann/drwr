# Command author notes (Event_Processor)

Plugin and core command factories that mutate the diagram should follow the
**Command_Reduce** path:

1. **Emit patches** — implement `reduce(doc): EventBatch` using Sync / structure
   helpers (`eventBatch`, `nodeStyled`, `nodeAdded`, …). Prefer self-contained
   patches (include `node` / `connector` records) so remote apply needs less
   store lookup.
2. **Never call store mutators inside `reduce`** — no `updateNode`, `addNode`,
   `replaceDocument`, etc. Document mutation happens only via
   `applyBatch` / `commitBatch` in the engine.
3. **Never add WASM apply kinds** — do not invent new Sync event types for a
   future Zig/WASM processor; stay on the existing Sync_Event_Set (and the few
   Document_Structure_Patch kinds for groups/defaults/colors).

### Adapter-owned side maps

Some plugins keep payload outside `NodeRecord` (corner radius, image src,
code-block text). For those:

- Keep `reduce` pure (document fields only — often a style/bounds touch).
- Implement `syncAdapterEffects("forward" | "inverse")` so the reduce-path
  history entry can restore Maps on undo/redo without re-running `reduce`.
- Do not put adapter Map updates inside `reduce`.

Create/duplicate/z-order helpers that already re-export core factories inherit
`reduce` from `@drwr/core`; prefer those over local mutating duplicates.
