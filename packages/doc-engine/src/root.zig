//! Doc_Engine WASM / host entry — shared Sync apply for core + durable Lambda.

const std = @import("std");
const builtin = @import("builtin");
const engine_mod = @import("engine.zig");

pub const crdt = @import("crdt.zig");
pub const document = @import("document.zig");
pub const ops = @import("ops.zig");
pub const oplog = @import("oplog.zig");
pub const path = @import("path.zig");
pub const Engine = engine_mod.Engine;

comptime {
    // Pull convergence + idempotency tests into the test binary.
    _ = @import("convergence_test.zig");
}

const is_wasm = builtin.cpu.arch == .wasm32;

var host_gpa_state: if (is_wasm) void else std.heap.DebugAllocator(.{}) = if (is_wasm) {} else .{};
var engine_storage: ?Engine = null;

fn allocator() std.mem.Allocator {
    if (is_wasm) {
        return std.heap.wasm_allocator;
    }
    return host_gpa_state.allocator();
}

fn enginePtr() ?*Engine {
    if (engine_storage == null) return null;
    return &engine_storage.?;
}

/// Allocate `size` bytes in engine linear memory for host→WASM JSON input.
export fn doc_alloc(size: usize) ?[*]u8 {
    if (size == 0) return null;
    const buf = allocator().alloc(u8, size) catch return null;
    return buf.ptr;
}

/// Free a buffer previously returned by `doc_alloc`.
export fn doc_free(ptr: ?[*]u8, size: usize) void {
    if (ptr == null or size == 0) return;
    allocator().free(ptr.?[0..size]);
}

export fn doc_create() i32 {
    if (engine_storage != null) {
        engine_storage.?.deinit();
        engine_storage = null;
    }
    engine_storage = Engine.init(allocator());
    return 0;
}

export fn doc_destroy() void {
    if (engine_storage) |*eng| {
        eng.deinit();
        engine_storage = null;
    }
}

export fn doc_load_json(ptr: [*]const u8, len: usize) i32 {
    const eng = enginePtr() orelse return -1;
    return eng.loadJson(ptr[0..len]);
}

/// Apply a batch of CmRDT Ops (JSON). Each Op is applied independently.
/// Returns 0 if all Ops succeeded, negative count of failures on partial error.
/// On partial failure, per-Op error details available via doc_last_error_ptr/len.
/// Validates: Requirements 2.7, 13.1, 13.2, 13.3.
export fn doc_apply_ops_json(ptr: [*]const u8, len: usize) i32 {
    const eng = enginePtr() orelse return -1;
    return eng.applyOpsJson(ptr[0..len]);
}

/// On success returns a pointer to UTF-8 JSON in WASM linear memory (wasm32).
/// Byte length is available via `doc_export_len`. Pointer stays valid until the
/// next export/load/destroy. On failure returns 0 and sets `doc_last_error_*`.
export fn doc_export_json() i32 {
    const eng = enginePtr() orelse return 0;
    if (eng.exportJson() < 0) return 0;
    const slice = eng.exportSlice();
    if (slice.len == 0) return 0;
    return @intCast(@intFromPtr(slice.ptr));
}

export fn doc_export_len() usize {
    const eng = enginePtr() orelse return 0;
    return eng.exportLen();
}

export fn doc_last_error_ptr() [*]const u8 {
    const eng = enginePtr() orelse return not_created_msg.ptr;
    return eng.lastErrorPtr();
}

export fn doc_last_error_len() usize {
    const eng = enginePtr() orelse return not_created_msg.len;
    return eng.lastErrorLen();
}

const not_created_msg = "doc_engine: not created";

// ── Lamport Clock & Peer ID WASM exports (Req 11) ──────────────────────────

/// Set the local peer ID used for CRDT conflict resolution.
/// Returns 0 on success, -1 on error (check doc_last_error_*).
export fn doc_set_peer_id(ptr: [*]const u8, len: usize) i32 {
    const eng = enginePtr() orelse return -1;
    return eng.setPeerId(ptr[0..len]);
}

/// Return the current Lamport clock value.
export fn doc_get_clock() u64 {
    const eng = enginePtr() orelse return 0;
    return eng.getClock();
}

/// Restore the Lamport clock on reload (Req 11.4).
/// Caller should pass the persisted value — the engine will use it directly.
/// (On load from JSON, the engine already handles +1 internally.)
export fn doc_set_clock(ts: u64) void {
    const eng = enginePtr() orelse return;
    eng.setClock(ts);
}

// ── Tombstone Garbage Collection (Req 14.1, 14.2) ──────────────────────────

/// Remove all tombstones with timestamp ≤ cutoff_ts and their associated field_meta.
/// Returns 0 on success, -1 on error (check doc_last_error_*).
/// Validates: Requirements 14.1, 14.2.
export fn doc_gc_tombstones(cutoff_ts: u64) i32 {
    const eng = enginePtr() orelse return -1;
    return eng.gcTombstones(cutoff_ts);
}

// ── Undo/Redo (Req 7.1–7.5) ────────────────────────────────────────────────

/// Undo the most recent local Op. Returns 0 on success, -1 if nothing to undo.
/// On success, the inverse Op JSON is available via doc_last_error_ptr/len
/// (the TS layer should submit it through the normal Op_Buffer wire path).
/// Validates: Requirements 7.2, 7.3, 7.4.
export fn doc_undo() i32 {
    const eng = enginePtr() orelse return -1;
    return eng.docUndo();
}

/// Redo the most recently undone Op. Returns 0 on success, -1 if nothing to redo.
/// On success, the re-applied Op JSON is available via doc_last_error_ptr/len.
/// Validates: Requirement 7.5.
export fn doc_redo() i32 {
    const eng = enginePtr() orelse return -1;
    return eng.docRedo();
}

// ── Unit tests (host target via `zig build test`) ───────────────────────────

const testing = std.testing;

const empty_doc =
    \\{"id":"document-1","name":"Untitled","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":[],"connectors":[]}
;

fn testEngine() !Engine {
    var eng = Engine.init(testing.allocator);
    try testing.expectEqual(@as(i32, 0), eng.loadJson(empty_doc));
    return eng;
}

test "load and export round-trip produces map format" {
    var eng = try testEngine();
    defer eng.deinit();
    try testing.expect(eng.exportJson() > 0);
    const out = eng.exportSlice();
    // Export produces map (object) format — empty maps serialize as {}
    try testing.expect(std.mem.indexOf(u8, out, "\"nodes\":{}") != null);
    try testing.expect(std.mem.indexOf(u8, out, "\"connectors\":{}") != null);
    // Version bumped from 1 → 2 on migration (array→map conversion)
    try testing.expect(std.mem.indexOf(u8, out, "\"version\":2") != null);
}

test "CRDT metadata initialized on load — fields get ts=0, peer=_init" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert a node via CmRDT Ops to populate the document
    const ops_json =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":5,"y":10,"width":20,"height":20},"rotation":0,"scaleX":1,"scaleY":1,"zIndex":0,"style":{"fill":"#e4e4e7","stroke":"#171717","strokeWidth":1,"strokeDasharray":"solid","fillOpacity":1,"strokeOpacity":1},"label":{"text":""}},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // Re-load the exported doc to trigger CRDT init from document content
    try testing.expect(eng.exportJson() > 0);
    const exported = try testing.allocator.dupe(u8, eng.exportSlice());
    defer testing.allocator.free(exported);

    var eng2 = Engine.init(testing.allocator);
    defer eng2.deinit();
    try testing.expectEqual(@as(i32, 0), eng2.loadJson(exported));

    // collection_meta should have "nodes/n1" as live entry
    const col_entry = eng2.crdt_state.collection_meta.get("nodes/n1");
    try testing.expect(col_entry != null);
    try testing.expect(col_entry.?.tombstone == null); // live, no tombstone

    // field_meta should have entries for scalar fields inside the node
    const bounds_x = eng2.crdt_state.field_meta.get("nodes/n1/bounds/x");
    try testing.expect(bounds_x != null);
    try testing.expectEqual(@as(u64, 0), bounds_x.?.timestamp);
    try testing.expectEqualStrings("_init", bounds_x.?.peer_id);

    // clock restored from persisted _crdt_clock
    try testing.expectEqualStrings("_init", eng2.crdt_state.peer_id);
}

test "CRDT metadata initialized for connectors and groups" {
    const doc_with_all =
        \\{"id":"d1","name":"T","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":{"n1":{"id":"n1","type":"rect","bounds":{"x":0,"y":0,"width":20,"height":20}}},"connectors":{"c1":{"id":"c1","type":"line","source":{"kind":"port","nodeId":"n1"}}},"groups":{"g1":{"id":"g1","memberRefs":[{"kind":"node","id":"n1"}]}}}
    ;
    var eng = Engine.init(testing.allocator);
    defer eng.deinit();
    try testing.expectEqual(@as(i32, 0), eng.loadJson(doc_with_all));

    // nodes/n1 registered
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") != null);
    // connectors/c1 registered
    try testing.expect(eng.crdt_state.collection_meta.get("connectors/c1") != null);
    // groups/g1 registered
    try testing.expect(eng.crdt_state.collection_meta.get("groups/g1") != null);

    // field_meta for a connector field
    const source_kind = eng.crdt_state.field_meta.get("connectors/c1/source/kind");
    try testing.expect(source_kind != null);
    try testing.expectEqual(@as(u64, 0), source_kind.?.timestamp);
}

test "CRDT state is cleared on document reload" {
    const doc1 =
        \\{"id":"d1","name":"T","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":{"n1":{"id":"n1","type":"rect","bounds":{"x":0,"y":0,"width":20,"height":20}}},"connectors":{}}
    ;
    const doc2 =
        \\{"id":"d2","name":"T2","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":{},"connectors":{"c1":{"id":"c1","type":"line"}}}
    ;
    var eng = Engine.init(testing.allocator);
    defer eng.deinit();

    try testing.expectEqual(@as(i32, 0), eng.loadJson(doc1));
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") != null);

    // Load a different doc — old CRDT state must be gone
    try testing.expectEqual(@as(i32, 0), eng.loadJson(doc2));
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") == null);
    try testing.expect(eng.crdt_state.collection_meta.get("connectors/c1") != null);
}

test "Lamport clock: increment returns sequential values" {
    var eng = try testEngine();
    defer eng.deinit();

    try testing.expectEqual(@as(u64, 0), eng.crdt_state.clock);
    const t1 = eng.crdt_state.incrementClock();
    try testing.expectEqual(@as(u64, 1), t1);
    const t2 = eng.crdt_state.incrementClock();
    try testing.expectEqual(@as(u64, 2), t2);
    try testing.expectEqual(@as(u64, 2), eng.getClock());
}

test "Lamport clock: advance on remote Op with higher timestamp" {
    var eng = try testEngine();
    defer eng.deinit();

    // Local clock = 0; remote ts = 10 → clock becomes 11
    eng.crdt_state.advanceClock(10);
    try testing.expectEqual(@as(u64, 11), eng.getClock());

    // Remote ts = 5 (lower) → clock still advances by 1 to 12
    eng.crdt_state.advanceClock(5);
    try testing.expectEqual(@as(u64, 12), eng.getClock());

    // Remote ts = 12 (equal) → clock advances to 13
    eng.crdt_state.advanceClock(12);
    try testing.expectEqual(@as(u64, 13), eng.getClock());
}

test "Lamport clock: persisted in export and restored on load (Req 11.3/11.4)" {
    var eng = try testEngine();
    defer eng.deinit();

    // Simulate local Ops incrementing the clock
    _ = eng.crdt_state.incrementClock(); // 1
    _ = eng.crdt_state.incrementClock(); // 2
    _ = eng.crdt_state.incrementClock(); // 3
    try testing.expectEqual(@as(u64, 3), eng.getClock());

    // Export should persist clock=3 in _crdt_clock field
    try testing.expect(eng.exportJson() > 0);
    const exported = try testing.allocator.dupe(u8, eng.exportSlice());
    defer testing.allocator.free(exported);
    try testing.expect(std.mem.indexOf(u8, exported, "\"_crdt_clock\":3") != null);

    // Reload — clock should be persisted_ts + 1 = 4 (Req 11.4)
    var eng2 = Engine.init(testing.allocator);
    defer eng2.deinit();
    try testing.expectEqual(@as(i32, 0), eng2.loadJson(exported));
    try testing.expectEqual(@as(u64, 4), eng2.getClock());
}

test "Lamport clock: doc_set_peer_id changes peer identity" {
    var eng = try testEngine();
    defer eng.deinit();

    try testing.expectEqualStrings("_init", eng.crdt_state.peer_id);
    try testing.expectEqual(@as(i32, 0), eng.setPeerId("peer-abc"));
    try testing.expectEqualStrings("peer-abc", eng.crdt_state.peer_id);
}

test "Lamport clock: doc_set_clock allows manual clock restore" {
    var eng = try testEngine();
    defer eng.deinit();

    eng.setClock(42);
    try testing.expectEqual(@as(u64, 42), eng.getClock());
    _ = eng.crdt_state.incrementClock();
    try testing.expectEqual(@as(u64, 43), eng.getClock());
}

test "Lamport clock: fresh doc without _crdt_clock starts at 0" {
    const fresh_doc =
        \\{"id":"d1","name":"T","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":{},"connectors":{}}
    ;
    var eng = Engine.init(testing.allocator);
    defer eng.deinit();
    try testing.expectEqual(@as(i32, 0), eng.loadJson(fresh_doc));
    // No _crdt_clock field → clock stays at 0 (no persisted state)
    try testing.expectEqual(@as(u64, 0), eng.getClock());
}

// ── doc_apply_ops_json Tests (Req 2.7, 13.1, 13.2, 13.3) ───────────────────

test "applyOpsJson: wrapper object format — all ops succeed returns 0" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert a node first, then set a field on it.
    const ops_json =
        \\{"ops":[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":42,"ts":2,"peer":"peer-a"}
        \\]}
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // Verify the node was inserted and field was set.
    try testing.expect(eng.exportJson() > 0);
    const out = eng.exportSlice();
    try testing.expect(std.mem.indexOf(u8, out, "\"n1\"") != null);
    try testing.expect(std.mem.indexOf(u8, out, "\"x\":42") != null);
}

test "applyOpsJson: bare array format succeeds" {
    var eng = try testEngine();
    defer eng.deinit();

    const ops_json =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    try testing.expect(eng.exportJson() > 0);
    const out = eng.exportSlice();
    try testing.expect(std.mem.indexOf(u8, out, "\"n1\"") != null);
}

test "applyOpsJson: partial failure — valid ops succeed, invalid ops reported" {
    var eng = try testEngine();
    defer eng.deinit();

    // First op is valid insert, second op targets non-existent node (fails),
    // third op is valid set on the inserted node.
    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/nonexistent/bounds/x","value":99,"ts":2,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":100,"ts":3,"peer":"peer-a"}
        \\]
    ;
    const result = eng.applyOpsJson(ops_json);
    // Should return -1 (one error).
    try testing.expectEqual(@as(i32, -1), result);

    // Error buffer should contain JSON array with index=1.
    // (Must check before exportJson, which clears the error buffer.)
    const err_len = eng.lastErrorLen();
    try testing.expect(err_len > 0);
    const err_buf = eng.lastErrorPtr()[0..err_len];
    try testing.expect(std.mem.indexOf(u8, err_buf, "\"index\":1") != null);
    try testing.expect(std.mem.indexOf(u8, err_buf, "parent entry does not exist") != null);
    try testing.expect(std.mem.indexOf(u8, err_buf, "op=set") != null);
    try testing.expect(std.mem.indexOf(u8, err_buf, "path=/nodes/nonexistent/bounds/x") != null);
    try testing.expect(std.mem.indexOf(u8, err_buf, "id=nonexistent") != null);

    // Valid ops should still have been applied.
    try testing.expect(eng.exportJson() > 0);
    const out = eng.exportSlice();
    try testing.expect(std.mem.indexOf(u8, out, "\"n1\"") != null);
    try testing.expect(std.mem.indexOf(u8, out, "\"x\":100") != null);
}

test "applyOpsJson: returns negative count matching number of failures" {
    var eng = try testEngine();
    defer eng.deinit();

    // Three ops, all targeting non-existent nodes.
    const ops_json =
        \\[
        \\  {"op":"set","path":"/nodes/x1/bounds/x","value":1,"ts":1,"peer":"p"},
        \\  {"op":"set","path":"/nodes/x2/bounds/x","value":2,"ts":2,"peer":"p"},
        \\  {"op":"set","path":"/nodes/x3/bounds/x","value":3,"ts":3,"peer":"p"}
        \\]
    ;
    const result = eng.applyOpsJson(ops_json);
    try testing.expectEqual(@as(i32, -3), result);
}

test "applyOpsJson: delete op works in batch" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert then delete in same batch.
    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":2,"peer":"peer-a"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    try testing.expect(eng.exportJson() > 0);
    const out = eng.exportSlice();
    // Node should be deleted.
    try testing.expect(std.mem.indexOf(u8, out, "\"n1\"") == null);
}

test "applyOpsJson: invalid JSON returns -1" {
    var eng = try testEngine();
    defer eng.deinit();

    try testing.expectEqual(@as(i32, -1), eng.applyOpsJson("not json{{{"));
    try testing.expect(eng.lastErrorLen() > 0);
}

test "applyOpsJson: no document loaded returns -1" {
    var eng = Engine.init(testing.allocator);
    defer eng.deinit();

    try testing.expectEqual(@as(i32, -1), eng.applyOpsJson("[]"));
}

test "applyOpsJson: empty array returns 0" {
    var eng = try testEngine();
    defer eng.deinit();

    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson("[]"));
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson("{\"ops\":[]}"));
}

test "applyOpsJson: unknown op kind reported as error" {
    var eng = try testEngine();
    defer eng.deinit();

    const ops_json =
        \\[{"op":"unknown","path":"/nodes","ts":1,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, -1), eng.applyOpsJson(ops_json));
    const err_buf = eng.lastErrorPtr()[0..eng.lastErrorLen()];
    try testing.expect(std.mem.indexOf(u8, err_buf, "unknown op kind") != null);
}

test "applyOpsJson: missing fields reported as errors" {
    var eng = try testEngine();
    defer eng.deinit();

    // Missing 'op' field.
    const ops_json =
        \\[{"path":"/nodes","ts":1,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, -1), eng.applyOpsJson(ops_json));
    const err_buf = eng.lastErrorPtr()[0..eng.lastErrorLen()];
    try testing.expect(std.mem.indexOf(u8, err_buf, "'op' field") != null);
}

// ── doc_gc_tombstones Tests (Req 14.1, 14.2) ───────────────────────────────

test "gcTombstones: removes tombstones with ts <= cutoff" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert two nodes, then delete them at different timestamps.
    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"},
        \\  {"op":"insert","path":"/nodes","id":"n2","value":{"id":"n2","type":"circle","bounds":{"x":10,"y":10}},"ts":2,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":5,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n2","ts":10,"peer":"peer-a"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // Both tombstones should exist.
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") != null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1").?.tombstone != null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2") != null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2").?.tombstone != null);

    // GC with cutoff=7 — should remove n1 (ts=5 ≤ 7) but keep n2 (ts=10 > 7).
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(7));

    // n1 tombstone should be gone entirely from collection_meta.
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") == null);
    // n2 tombstone should still be present.
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2") != null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2").?.tombstone != null);
}

test "gcTombstones: removes associated field_meta entries" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert a node with fields, then delete it.
    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":5,"y":10}},"ts":1,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":3,"peer":"peer-a"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // After delete, field_meta for paths under n1 should already be cleaned by applyDelete.
    // But let's insert again to create field_meta, then delete and verify GC cleans remaining metadata.
    const ops_json2 =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n2","value":{"id":"n2","type":"star","bounds":{"x":1,"y":2},"color":"blue"},"ts":5,"peer":"peer-b"},
        \\  {"op":"delete","path":"/nodes","id":"n2","ts":8,"peer":"peer-b"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json2));

    // Tombstone for n2 exists with ts=8.
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2") != null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2").?.tombstone != null);

    // GC with cutoff=10 — should remove n1 (ts=3) and n2 (ts=8).
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(10));

    // Both tombstones should be gone.
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") == null);
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n2") == null);
}

test "gcTombstones: cutoff exactly equals tombstone timestamp — removed" {
    var eng = try testEngine();
    defer eng.deinit();

    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":5,"peer":"peer-a"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // GC with cutoff exactly at tombstone ts (5) — should remove it (≤ cutoff).
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(5));
    try testing.expect(eng.crdt_state.collection_meta.get("nodes/n1") == null);
}

test "gcTombstones: does not remove live entries" {
    var eng = try testEngine();
    defer eng.deinit();

    // Insert a node (it stays live, no delete).
    const ops_json =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // GC with a high cutoff — live entries should be untouched.
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(100));

    // n1 should still be live in collection_meta.
    const entry = eng.crdt_state.collection_meta.get("nodes/n1");
    try testing.expect(entry != null);
    try testing.expect(entry.?.tombstone == null);
}

test "gcTombstones: no document loaded returns -1" {
    var eng = Engine.init(testing.allocator);
    defer eng.deinit();

    try testing.expectEqual(@as(i32, -1), eng.gcTombstones(10));
    try testing.expect(eng.lastErrorLen() > 0);
}

test "gcTombstones: no tombstones to collect returns 0" {
    var eng = try testEngine();
    defer eng.deinit();

    // No ops applied — no tombstones.
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(100));
}
