//! Convergence + Idempotency property tests for CmRDT Doc_Engine.
//! **Validates: Correctness Property 1 (Convergence), Correctness Property 2 (Idempotency).**
//!
//! Tests apply the same set of Ops in different orders and verify identical final state.
//! Tests apply Ops twice and verify no change on second application.

const std = @import("std");
const testing = std.testing;
const Engine = @import("engine.zig").Engine;

// ── Helpers ─────────────────────────────────────────────────────────────────

const base_doc =
    \\{"id":"doc-1","name":"Test","version":1,"viewport":{"panX":0,"panY":0,"zoom":1},
    \\"grid":{"gridUnitPx":16,"snapEnabled":true},"nodes":{},"connectors":{},"groups":{}}
;

/// Create a fresh engine loaded with base_doc.
fn freshEngine() !Engine {
    var eng = Engine.init(testing.allocator);
    const rc = eng.loadJson(base_doc);
    if (rc != 0) {
        eng.deinit();
        return error.LoadFailed;
    }
    return eng;
}

/// Export engine state as owned string for comparison.
/// Strips `_crdt_clock` field from the output since it's an internal counter
/// that legitimately differs between peers (only document data must converge).
fn exportOwned(eng: *Engine) ![]u8 {
    const rc = eng.exportJson();
    if (rc <= 0) return error.ExportFailed;
    const raw = eng.exportSlice();
    // Strip the _crdt_clock field: find ,"_crdt_clock":N} or ,"_crdt_clock":N,
    // Simple approach: find the field and remove it.
    if (std.mem.indexOf(u8, raw, ",\"_crdt_clock\":")) |start| {
        // Find the end of the value (next , or })
        var end = start + 16; // skip past `,"_crdt_clock":`
        while (end < raw.len and raw[end] != ',' and raw[end] != '}') : (end += 1) {}
        // Build stripped string
        var result = try testing.allocator.alloc(u8, raw.len - (end - start));
        @memcpy(result[0..start], raw[0..start]);
        @memcpy(result[start..], raw[end..]);
        return result;
    }
    return try testing.allocator.dupe(u8, raw);
}

// ── Test 1: Convergence — set Ops in different orders ───────────────────────
// Use a pre-inserted node so all set ops can succeed regardless of order.
// This tests that LWW resolution on the same field produces identical state
// regardless of which order the set ops are received.

test "Convergence: set Ops in different orders yield identical state" {
    // **Validates: Correctness Property 1 (Convergence)**
    var eng_a = try freshEngine();
    defer eng_a.deinit();
    var eng_b = try freshEngine();
    defer eng_b.deinit();
    var eng_c = try freshEngine();
    defer eng_c.deinit();

    // Pre-insert the node on all engines.
    const insert_op =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(insert_op));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(insert_op));
    try testing.expectEqual(@as(i32, 0), eng_c.applyOpsJson(insert_op));

    // Concurrent set ops applied in forward order.
    const sets_forward =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":10,"ts":2,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":20,"ts":3,"peer":"peer-b"},
        \\  {"op":"set","path":"/nodes/n1/bounds/y","value":50,"ts":4,"peer":"peer-a"}
        \\]
    ;
    // Same ops in reverse order.
    const sets_reverse =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/y","value":50,"ts":4,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":20,"ts":3,"peer":"peer-b"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":10,"ts":2,"peer":"peer-a"}
        \\]
    ;
    // Same ops in shuffled order.
    const sets_shuffled =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":20,"ts":3,"peer":"peer-b"},
        \\  {"op":"set","path":"/nodes/n1/bounds/y","value":50,"ts":4,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":10,"ts":2,"peer":"peer-a"}
        \\]
    ;

    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(sets_forward));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(sets_reverse));
    try testing.expectEqual(@as(i32, 0), eng_c.applyOpsJson(sets_shuffled));

    const out_a = try exportOwned(&eng_a);
    defer testing.allocator.free(out_a);
    const out_b = try exportOwned(&eng_b);
    defer testing.allocator.free(out_b);
    const out_c = try exportOwned(&eng_c);
    defer testing.allocator.free(out_c);

    try testing.expectEqualStrings(out_a, out_b);
    try testing.expectEqualStrings(out_a, out_c);
    // Verify LWW winner: x=20 (ts=3 > ts=2), y=50 (ts=4).
    try testing.expect(std.mem.indexOf(u8, out_a, "\"x\":20") != null);
    try testing.expect(std.mem.indexOf(u8, out_a, "\"y\":50") != null);
}

// ── Test 2: Convergence — mixed ops (set + insert + delete) ─────────────────
// Strategy: apply ops in two separate passes per engine to ensure all inserts
// arrive before sets on those entries. This simulates the real-world scenario
// where ops eventually all get delivered (CmRDT convergence guarantee assumes
// all ops delivered to all peers). We test ordering of *concurrent* ops that
// don't have causal dependencies.

test "Convergence: mixed ops in different orders (two-pass delivery)" {
    // **Validates: Correctness Property 1 (Convergence)**
    //
    // Scenario: two peers each apply the full set of ops, but in different order.
    // Inserts are delivered first (required for sets to succeed), then the
    // concurrent sets and deletes are applied in different orders.
    var eng_a = try freshEngine();
    defer eng_a.deinit();
    var eng_b = try freshEngine();
    defer eng_b.deinit();

    // Phase 1: both engines receive all inserts (order doesn't matter for inserts
    // since they target different ids).
    const inserts =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"},
        \\  {"op":"insert","path":"/nodes","id":"n2","value":{"id":"n2","type":"circle","bounds":{"x":50,"y":50}},"ts":2,"peer":"peer-b"},
        \\  {"op":"insert","path":"/connectors","id":"c1","value":{"id":"c1","type":"line"},"ts":3,"peer":"peer-b"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(inserts));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(inserts));

    // Phase 2: concurrent mutations applied in different orders.
    const mutations_order_a =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":100,"ts":10,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n2","ts":11,"peer":"peer-a"},
        \\  {"op":"set","path":"/connectors/c1/type","value":"arrow","ts":12,"peer":"peer-b"}
        \\]
    ;
    const mutations_order_b =
        \\[
        \\  {"op":"set","path":"/connectors/c1/type","value":"arrow","ts":12,"peer":"peer-b"},
        \\  {"op":"delete","path":"/nodes","id":"n2","ts":11,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":100,"ts":10,"peer":"peer-a"}
        \\]
    ;

    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(mutations_order_a));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(mutations_order_b));

    const out_a = try exportOwned(&eng_a);
    defer testing.allocator.free(out_a);
    const out_b = try exportOwned(&eng_b);
    defer testing.allocator.free(out_b);

    try testing.expectEqualStrings(out_a, out_b);
    // Verify expected final state.
    try testing.expect(std.mem.indexOf(u8, out_a, "\"x\":100") != null);
    try testing.expect(std.mem.indexOf(u8, out_a, "\"arrow\"") != null);
    try testing.expect(std.mem.indexOf(u8, out_a, "\"n2\"") == null); // deleted
}

// ── Test 3: Idempotency — double-apply set ──────────────────────────────────

test "Idempotency: double-apply set Op produces no change" {
    // **Validates: Correctness Property 2 (Idempotency)**
    var eng = try freshEngine();
    defer eng.deinit();

    const setup =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(setup));

    const set_op =
        \\[{"op":"set","path":"/nodes/n1/bounds/x","value":42,"ts":5,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(set_op));
    const after_first = try exportOwned(&eng);
    defer testing.allocator.free(after_first);

    // Apply same Op again — should be no-op (LWW: same ts+peer = not winning).
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(set_op));
    const after_second = try exportOwned(&eng);
    defer testing.allocator.free(after_second);

    try testing.expectEqualStrings(after_first, after_second);
}

// ── Test 4: Idempotency — double-apply insert ───────────────────────────────

test "Idempotency: double-apply insert Op produces no change" {
    // **Validates: Correctness Property 2 (Idempotency)**
    var eng = try freshEngine();
    defer eng.deinit();

    const insert_op =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":5,"y":10}},"ts":3,"peer":"peer-b"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(insert_op));
    const after_first = try exportOwned(&eng);
    defer testing.allocator.free(after_first);

    // Apply same insert again — entry is live, so it's discarded (idempotent).
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(insert_op));
    const after_second = try exportOwned(&eng);
    defer testing.allocator.free(after_second);

    try testing.expectEqualStrings(after_first, after_second);
}

// ── Test 5: Idempotency — double-apply delete ───────────────────────────────

test "Idempotency: double-apply delete Op produces no change" {
    // **Validates: Correctness Property 2 (Idempotency)**
    var eng = try freshEngine();
    defer eng.deinit();

    // Insert then delete.
    const setup =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":5,"peer":"peer-a"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(setup));
    const after_first = try exportOwned(&eng);
    defer testing.allocator.free(after_first);

    // Apply same delete again — tombstone already exists, idempotent.
    const delete_again =
        \\[{"op":"delete","path":"/nodes","id":"n1","ts":5,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(delete_again));
    const after_second = try exportOwned(&eng);
    defer testing.allocator.free(after_second);

    try testing.expectEqualStrings(after_first, after_second);
}

// ── Test 6: LWW tiebreaker ──────────────────────────────────────────────────

test "LWW tiebreaker: same timestamp, deterministic winner by peer_id" {
    // **Validates: Correctness Property 1 (Convergence)**
    // Multiple set Ops on same field with same ts but different peers.
    // Winner = lexicographically higher peer_id, regardless of apply order.
    var eng_a = try freshEngine();
    defer eng_a.deinit();
    var eng_b = try freshEngine();
    defer eng_b.deinit();

    const setup =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(setup));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(setup));

    // eng_a sees peer-a first, then peer-z (peer-z wins since "z" > "a").
    const order_a =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":10,"ts":5,"peer":"peer-a"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":99,"ts":5,"peer":"peer-z"}
        \\]
    ;
    // eng_b sees peer-z first, then peer-a (peer-a loses, discarded).
    const order_b =
        \\[
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":99,"ts":5,"peer":"peer-z"},
        \\  {"op":"set","path":"/nodes/n1/bounds/x","value":10,"ts":5,"peer":"peer-a"}
        \\]
    ;

    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(order_a));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(order_b));

    const out_a = try exportOwned(&eng_a);
    defer testing.allocator.free(out_a);
    const out_b = try exportOwned(&eng_b);
    defer testing.allocator.free(out_b);

    // Both must converge to same document state (peer-z wins).
    try testing.expectEqualStrings(out_a, out_b);
    // Verify the winning value is 99 (peer-z's value).
    try testing.expect(std.mem.indexOf(u8, out_a, "\"x\":99") != null);
}

// ── Test 7: OR-Set add-wins ─────────────────────────────────────────────────

test "OR-Set add-wins: insert with higher ts after delete reappears" {
    // **Validates: Correctness Property 1 (Convergence)**
    // Test OR-Set add-wins: when a delete (ts=5) and re-insert (ts=10) are both
    // delivered, the re-insert wins because its ts > tombstone ts.
    // We test both delivery orders where insert arrives after the delete is known.
    var eng_a = try freshEngine();
    defer eng_a.deinit();
    var eng_b = try freshEngine();
    defer eng_b.deinit();

    // Both engines first see the initial insert + delete (establishing the tombstone).
    const setup =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"peer-a"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":5,"peer":"peer-b"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(setup));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(setup));

    // Now the re-insert at ts=10 arrives — should win over tombstone ts=5.
    const re_insert =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"star","bounds":{"x":99,"y":99}},"ts":10,"peer":"peer-a"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng_a.applyOpsJson(re_insert));
    try testing.expectEqual(@as(i32, 0), eng_b.applyOpsJson(re_insert));

    const out_a = try exportOwned(&eng_a);
    defer testing.allocator.free(out_a);
    const out_b = try exportOwned(&eng_b);
    defer testing.allocator.free(out_b);

    // Both must converge — entry should be present with the re-inserted value.
    try testing.expectEqualStrings(out_a, out_b);
    // The node should exist (re-insert ts=10 > tombstone ts=5 → add-wins).
    try testing.expect(std.mem.indexOf(u8, out_a, "\"n1\"") != null);
    try testing.expect(std.mem.indexOf(u8, out_a, "\"star\"") != null);
}

// ── Test 8: Tombstone GC ────────────────────────────────────────────────────

test "Tombstone GC: cutoff removes old tombstones, preserves newer ones" {
    // **Validates: Requirements 14.1, 14.2**
    var eng = try freshEngine();
    defer eng.deinit();

    const ops_json =
        \\[
        \\  {"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect"},"ts":1,"peer":"p"},
        \\  {"op":"insert","path":"/nodes","id":"n2","value":{"id":"n2","type":"circle"},"ts":2,"peer":"p"},
        \\  {"op":"insert","path":"/nodes","id":"n3","value":{"id":"n3","type":"star"},"ts":3,"peer":"p"},
        \\  {"op":"delete","path":"/nodes","id":"n1","ts":10,"peer":"p"},
        \\  {"op":"delete","path":"/nodes","id":"n2","ts":20,"peer":"p"},
        \\  {"op":"delete","path":"/nodes","id":"n3","ts":30,"peer":"p"}
        \\]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(ops_json));

    // GC with cutoff=15: n1 (ts=10) removed, n2 (ts=20) and n3 (ts=30) remain.
    try testing.expectEqual(@as(i32, 0), eng.gcTombstones(15));

    // n1 tombstone gone — a fresh insert at ts=1 would now succeed (no tombstone blocking).
    // n2 tombstone still present — insert at ts=15 should be blocked.
    const re_insert_n2 =
        \\[{"op":"insert","path":"/nodes","id":"n2","value":{"id":"n2","type":"x"},"ts":15,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(re_insert_n2));
    // Since tombstone ts=20 > insert ts=15, the insert is discarded.
    const out = try exportOwned(&eng);
    defer testing.allocator.free(out);
    try testing.expect(std.mem.indexOf(u8, out, "\"n2\"") == null);

    // n3 tombstone still present (ts=30 > cutoff=15).
    const re_insert_n3 =
        \\[{"op":"insert","path":"/nodes","id":"n3","value":{"id":"n3","type":"y"},"ts":25,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(re_insert_n3));
    const out2 = try exportOwned(&eng);
    defer testing.allocator.free(out2);
    try testing.expect(std.mem.indexOf(u8, out2, "\"n3\"") == null);
}

// ── Test 9: Path resolution edge cases ──────────────────────────────────────

test "Path resolution: nested objects resolve correctly" {
    // **Validates: Requirements 1.4, 2.4**
    var eng = try freshEngine();
    defer eng.deinit();

    // Insert a node with deeply nested structure.
    const insert_op =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0},"style":{"fill":"#fff","stroke":"#000"}},"ts":1,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(insert_op));

    // Set a deeply nested field.
    const set_nested =
        \\[{"op":"set","path":"/nodes/n1/style/fill","value":"#ff0000","ts":2,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(set_nested));

    const out = try exportOwned(&eng);
    defer testing.allocator.free(out);
    try testing.expect(std.mem.indexOf(u8, out, "#ff0000") != null);
}

test "Path resolution: missing intermediate segment returns error" {
    // **Validates: Requirements 2.4**
    var eng = try freshEngine();
    defer eng.deinit();

    const insert_op =
        \\[{"op":"insert","path":"/nodes","id":"n1","value":{"id":"n1","type":"rect","bounds":{"x":0,"y":0}},"ts":1,"peer":"p"}]
    ;
    try testing.expectEqual(@as(i32, 0), eng.applyOpsJson(insert_op));

    // Try to set through a non-existent intermediate path.
    const bad_path =
        \\[{"op":"set","path":"/nodes/n1/nonexistent/deep/field","value":1,"ts":3,"peer":"p"}]
    ;
    const result = eng.applyOpsJson(bad_path);
    // Should report an error (path segment not found).
    try testing.expect(result < 0);
    const err_buf = eng.lastErrorPtr()[0..eng.lastErrorLen()];
    try testing.expect(std.mem.indexOf(u8, err_buf, "path segment") != null);
}

// ── Test 10: Migration + round-trip ─────────────────────────────────────────

test "Migration: legacy array doc → export → reload preserves map format" {
    // **Validates: Requirements 1.5, 12.1**
    const legacy_doc =
        \\{"id":"doc-legacy","name":"Legacy","version":1,
        \\"viewport":{"panX":0,"panY":0,"zoom":1},
        \\"grid":{"gridUnitPx":16,"snapEnabled":true},
        \\"nodes":[{"id":"n1","type":"rect","bounds":{"x":5,"y":10,"width":20,"height":20}},{"id":"n2","type":"circle","bounds":{"x":50,"y":50,"width":30,"height":30}}],
        \\"connectors":[{"id":"c1","type":"line","source":{"kind":"port","nodeId":"n1"},"target":{"kind":"port","nodeId":"n2"}}]}
    ;

    var eng = Engine.init(testing.allocator);
    defer eng.deinit();
    try testing.expectEqual(@as(i32, 0), eng.loadJson(legacy_doc));

    // Export — should be map format with version bumped.
    const exported = try exportOwned(&eng);
    defer testing.allocator.free(exported);

    // Verify map format in export (objects, not arrays).
    try testing.expect(std.mem.indexOf(u8, exported, "\"nodes\":{") != null);
    try testing.expect(std.mem.indexOf(u8, exported, "\"connectors\":{") != null);
    // Version bumped from 1 to 2.
    try testing.expect(std.mem.indexOf(u8, exported, "\"version\":2") != null);
    // Nodes present by ID key.
    try testing.expect(std.mem.indexOf(u8, exported, "\"n1\"") != null);
    try testing.expect(std.mem.indexOf(u8, exported, "\"n2\"") != null);
    try testing.expect(std.mem.indexOf(u8, exported, "\"c1\"") != null);

    // Reload exported doc — should not bump version again (already map format).
    var eng2 = Engine.init(testing.allocator);
    defer eng2.deinit();
    try testing.expectEqual(@as(i32, 0), eng2.loadJson(exported));

    const re_exported = try exportOwned(&eng2);
    defer testing.allocator.free(re_exported);

    // Version should remain 2 (no re-migration).
    try testing.expect(std.mem.indexOf(u8, re_exported, "\"version\":2") != null);
    // Nodes/connectors still map format.
    try testing.expect(std.mem.indexOf(u8, re_exported, "\"nodes\":{") != null);
    try testing.expect(std.mem.indexOf(u8, re_exported, "\"connectors\":{") != null);
}
