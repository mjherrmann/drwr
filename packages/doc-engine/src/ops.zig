//! Op applicator for CmRDT operations.
//! Applies `set`, `insert`, and `delete` Ops against a document + CrdtState.
//!
//! Validates: Requirements 2.1, 3.1, 3.2, 3.3, 4.6, 4.7.

const std = @import("std");
const Allocator = std.mem.Allocator;
const crdt = @import("crdt.zig");
const path_mod = @import("path.zig");
const document = @import("document.zig");

const CrdtState = crdt.CrdtState;
const FieldMeta = crdt.FieldMeta;
const PathResult = path_mod.PathResult;

/// Result of applying an Op.
pub const OpResult = union(enum) {
    /// Op was applied successfully (value updated).
    applied,
    /// Op was discarded because it lost the LWW comparison (no error).
    discarded,
};

/// Errors that can occur during Op application.
pub const OpError = error{
    /// The parent collection entry is tombstoned (delete-wins). Silently discarded.
    ParentTombstoned,
    /// The parent entry does not exist and has no tombstone.
    ParentNotFound,
    /// Path resolution failed — segment not found in document tree.
    PathSegmentNotFound,
    /// Path resolution failed — intermediate segment is not an object.
    PathSegmentNotObject,
    /// Path is empty or invalid.
    InvalidPath,
    /// Allocator ran out of memory.
    OutOfMemory,
};

/// Apply a `set` Op to the document.
///
/// Algorithm:
/// 1. Extract collection path and entry id from the path (first two segments).
/// 2. Check collection_meta: if tombstoned → discard silently (Req 4.6).
/// 3. If entry does not exist in collection_meta and no tombstone → reject (Req 4.7).
/// 4. Resolve full path to parent ObjectMap + field key.
/// 5. Compare incoming (ts, peer) vs stored FieldMeta (Req 3.1).
/// 6. If incoming wins → update value + update FieldMeta (Req 3.2).
/// 7. If incoming loses → discard silently (Req 3.3).
pub fn applySet(
    crdt_state: *CrdtState,
    gpa: Allocator,
    arena: Allocator,
    doc: *std.json.ObjectMap,
    path_str: []const u8,
    value: std.json.Value,
    timestamp: u64,
    peer_id: []const u8,
) OpError!OpResult {
    // Strip leading slash for internal key format (collection_meta uses "nodes/n1" not "/nodes/n1").
    const effective = if (path_str.len > 0 and path_str[0] == '/') path_str[1..] else path_str;
    if (effective.len == 0) return error.InvalidPath;

    // Extract collection name and entry id (first two segments).
    // e.g. "nodes/n1/bounds/x" → collection="nodes", id="n1"
    const first_sep = std.mem.indexOfScalar(u8, effective, '/') orelse {
        // Single-segment path like "/nodes" — this is a top-level field set.
        // Top-level fields don't require collection entry checks.
        return applySetAtPath(crdt_state, gpa, arena, doc, effective, path_str, value, timestamp, peer_id);
    };

    const collection_name = effective[0..first_sep];
    const after_collection = effective[first_sep + 1 ..];

    // Check if this path targets a collection entry (nodes, connectors, groups).
    if (isKnownCollection(collection_name)) {
        // Extract entry id (second segment).
        const second_sep = std.mem.indexOfScalar(u8, after_collection, '/');
        const entry_id = if (second_sep) |pos| after_collection[0..pos] else after_collection;

        if (entry_id.len == 0) return error.InvalidPath;

        // Build collection_meta key: "collection/id"
        const col_key = std.fmt.allocPrint(arena, "{s}/{s}", .{ collection_name, entry_id }) catch
            return error.OutOfMemory;

        // Check collection_meta for tombstone/existence (Req 4.6, 4.7).
        if (crdt_state.collection_meta.get(col_key)) |entry| {
            if (entry.tombstone != null) {
                // Parent is tombstoned — discard silently (delete-wins, Req 4.6).
                return .discarded;
            }
            // Entry exists and is live — proceed to path resolution.
        } else {
            // Entry not in collection_meta at all — reject (Req 4.7).
            return error.ParentNotFound;
        }
    }

    // Resolve the full path and apply the set.
    return applySetAtPath(crdt_state, gpa, arena, doc, effective, path_str, value, timestamp, peer_id);
}

/// Compare two (timestamp, peer_id) tuples lexicographically.
/// Returns true if (ts_a, peer_a) wins over (ts_b, peer_b).
/// Higher timestamp wins first; if equal, lexicographically higher peer_id wins.
fn lwwWins(ts_a: u64, peer_a: []const u8, ts_b: u64, peer_b: []const u8) bool {
    if (ts_a > ts_b) return true;
    if (ts_a < ts_b) return false;
    // Timestamps equal — compare peer_id as byte strings.
    return std.mem.order(u8, peer_a, peer_b) == .gt;
}

/// Resolve path and apply the set value if incoming wins LWW comparison.
/// When both the existing value and incoming value are objects, performs a
/// recursive deep merge — per-leaf LWW so concurrent edits to different fields
/// of the same node both land without conflict.
fn applySetAtPath(
    crdt_state: *CrdtState,
    gpa: Allocator,
    arena: Allocator,
    doc: *std.json.ObjectMap,
    meta_key: []const u8,
    path_str: []const u8,
    value: std.json.Value,
    timestamp: u64,
    peer_id: []const u8,
) OpError!OpResult {
    // Resolve path to parent ObjectMap + key.
    const resolved = path_mod.resolvePath(doc, path_str) catch |err| switch (err) {
        error.EmptyPath => return error.InvalidPath,
        error.SegmentNotFound => return error.PathSegmentNotFound,
        error.SegmentNotObject => return error.PathSegmentNotObject,
    };

    // Deep merge: if both existing and incoming are objects, recurse per-key.
    if (value == .object) {
        if (resolved.parent.getPtr(resolved.key)) |existing_ptr| {
            if (existing_ptr.* == .object) {
                return applyDeepMerge(
                    crdt_state,
                    gpa,
                    arena,
                    &existing_ptr.object,
                    meta_key,
                    &value.object,
                    timestamp,
                    peer_id,
                );
            }
        }
    }

    // Scalar or non-matching types: fall through to LWW replace at this path.
    // Check LWW comparison against stored FieldMeta (Req 3.1).
    if (crdt_state.field_meta.get(meta_key)) |stored| {
        if (!lwwWins(timestamp, peer_id, stored.timestamp, stored.peer_id)) {
            // Incoming loses — discard (Req 3.3).
            return .discarded;
        }
    }
    // Else: no stored meta (new field creation) — incoming always wins.

    // Incoming wins — update value in document (Req 3.2).
    const cloned = document.cloneValue(arena, value) catch return error.OutOfMemory;

    if (resolved.parent.getPtr(resolved.key)) |existing_ptr| {
        existing_ptr.* = cloned;
    } else {
        // New field — allocate key and insert.
        const owned_key = arena.dupe(u8, resolved.key) catch return error.OutOfMemory;
        resolved.parent.put(arena, owned_key, cloned) catch return error.OutOfMemory;
    }

    // Update FieldMeta (Req 3.4).
    const meta_key_owned = arena.dupe(u8, meta_key) catch return error.OutOfMemory;
    const peer_id_owned = arena.dupe(u8, peer_id) catch return error.OutOfMemory;
    crdt_state.field_meta.put(gpa, meta_key_owned, .{
        .timestamp = timestamp,
        .peer_id = peer_id_owned,
    }) catch return error.OutOfMemory;

    // Advance the Lamport clock on remote Op receipt (Req 11.2).
    crdt_state.advanceClock(timestamp);

    return .applied;
}

/// Recursively merge an incoming object into an existing object, doing per-leaf
/// LWW at each terminal (non-object) value. Object keys present in the incoming
/// value but not in the existing value are inserted; keys in existing but not in
/// incoming are left untouched. This allows concurrent edits to different fields
/// of the same node (e.g. style vs bounds) to both land.
fn applyDeepMerge(
    crdt_state: *CrdtState,
    gpa: Allocator,
    arena: Allocator,
    target: *std.json.ObjectMap,
    parent_meta_key: []const u8,
    incoming: *const std.json.ObjectMap,
    timestamp: u64,
    peer_id: []const u8,
) OpError!OpResult {
    var any_applied = false;

    var it = incoming.iterator();
    while (it.next()) |entry| {
        const key = entry.key_ptr.*;
        const incoming_val = entry.value_ptr.*;

        // Build the field_meta key for this leaf: "parent_meta_key/key"
        const field_key = std.fmt.allocPrint(arena, "{s}/{s}", .{ parent_meta_key, key }) catch
            return error.OutOfMemory;

        // Recurse if both sides are objects.
        if (incoming_val == .object) {
            if (target.getPtr(key)) |existing_ptr| {
                if (existing_ptr.* == .object) {
                    const sub_result = try applyDeepMerge(
                        crdt_state,
                        gpa,
                        arena,
                        &existing_ptr.object,
                        field_key,
                        &incoming_val.object,
                        timestamp,
                        peer_id,
                    );
                    if (sub_result == .applied) any_applied = true;
                    continue;
                }
            }
        }

        // Leaf value (or type mismatch) — do LWW at this field.
        if (crdt_state.field_meta.get(field_key)) |stored| {
            if (!lwwWins(timestamp, peer_id, stored.timestamp, stored.peer_id)) {
                continue; // incoming loses this field
            }
        }

        // Incoming wins — clone and set.
        const cloned = document.cloneValue(arena, incoming_val) catch return error.OutOfMemory;
        if (target.getPtr(key)) |existing_ptr| {
            existing_ptr.* = cloned;
        } else {
            const owned_key = arena.dupe(u8, key) catch return error.OutOfMemory;
            target.put(arena, owned_key, cloned) catch return error.OutOfMemory;
        }

        // Update FieldMeta for this leaf.
        const meta_key_owned = arena.dupe(u8, field_key) catch return error.OutOfMemory;
        const peer_id_owned = arena.dupe(u8, peer_id) catch return error.OutOfMemory;
        crdt_state.field_meta.put(gpa, meta_key_owned, .{
            .timestamp = timestamp,
            .peer_id = peer_id_owned,
        }) catch return error.OutOfMemory;

        any_applied = true;
    }

    // Advance clock once for the whole merge operation.
    crdt_state.advanceClock(timestamp);

    return if (any_applied) .applied else .discarded;
}

/// Apply an `insert` Op to the document (OR-Set add).
///
/// Algorithm (Req 2.2, 4.1, 4.3):
/// 1. Extract collection path and entry id from path.
/// 2. Resolve collection path to the parent ObjectMap.
/// 3. Check collection_meta for the entry:
///    a. If entry is live (no tombstone) → duplicate/re-insert → discard (idempotent).
///    b. If tombstoned with tombstone.ts >= op.ts → discard (tombstone wins).
///    c. If tombstoned with tombstone.ts < op.ts → add-wins: insert + clear tombstone.
///    d. If entry not in collection_meta → fresh insert.
/// 4. Clone value into arena and add to collection ObjectMap.
/// 5. Register entry as live in collection_meta (tombstone = null).
/// 6. Initialize field_meta for all value fields via CrdtState.initObjectFields.
/// 7. Advance Lamport clock.
pub fn applyInsert(
    crdt_state: *CrdtState,
    gpa: Allocator,
    arena: Allocator,
    doc: *std.json.ObjectMap,
    path_str: []const u8,
    id: []const u8,
    value: std.json.Value,
    timestamp: u64,
    peer_id: []const u8,
) OpError!OpResult {
    // Strip leading slash.
    const effective = if (path_str.len > 0 and path_str[0] == '/') path_str[1..] else path_str;
    if (effective.len == 0) return error.InvalidPath;
    if (id.len == 0) return error.InvalidPath;

    // Validate it targets a known collection.
    if (!isKnownCollection(effective)) return error.PathSegmentNotFound;

    // Resolve collection to the ObjectMap (e.g. doc["nodes"]).
    const collection_ptr = doc.getPtr(effective) orelse return error.PathSegmentNotFound;
    if (collection_ptr.* != .object) return error.PathSegmentNotObject;
    const collection_map: *std.json.ObjectMap = &collection_ptr.object;

    // Build collection_meta key: "collection/id" (e.g. "nodes/n2").
    const col_key = std.fmt.allocPrint(arena, "{s}/{s}", .{ effective, id }) catch
        return error.OutOfMemory;

    // Check collection_meta for existing entry state.
    if (crdt_state.collection_meta.get(col_key)) |entry| {
        if (entry.tombstone) |tombstone| {
            // Entry is tombstoned — compare timestamps (Req 4.3).
            if (tombstone.timestamp >= timestamp) {
                // Tombstone wins (same or higher ts) — discard.
                return .discarded;
            }
            // Else: tombstone.ts < op.ts → add-wins, fall through to insert.
        } else {
            // Entry is live (no tombstone) — re-insert is a no-op (idempotent).
            return .discarded;
        }
    }
    // Else: entry not in collection_meta at all → fresh insert (Req 4.1).

    // Clone value into arena and insert into collection ObjectMap.
    const cloned = document.cloneValue(arena, value) catch return error.OutOfMemory;
    const owned_id = arena.dupe(u8, id) catch return error.OutOfMemory;
    collection_map.put(arena, owned_id, cloned) catch return error.OutOfMemory;

    // Register entry as live in collection_meta (clear tombstone).
    crdt_state.collection_meta.put(gpa, col_key, .{ .tombstone = null }) catch
        return error.OutOfMemory;

    // Initialize field_meta for all fields in the inserted value.
    const peer_id_owned = arena.dupe(u8, peer_id) catch return error.OutOfMemory;
    if (cloned == .object) {
        crdt_state.initObjectFields(gpa, arena, col_key, &cloned.object, peer_id_owned, timestamp) catch
            return error.OutOfMemory;
    }

    // Advance the Lamport clock on remote Op receipt (Req 11.2).
    crdt_state.advanceClock(timestamp);

    return .applied;
}

/// Apply a `delete` Op to the document (OR-Set remove / tombstone).
///
/// Algorithm (Req 2.3, 4.2, 4.4):
/// 1. Strip leading slash, validate collection name and id.
/// 2. Resolve collection path to the parent ObjectMap.
/// 3. Build collection_meta key ("collection/id").
/// 4. Check existing tombstone — if already tombstoned with ts >= op.ts, keep existing (LWW on tombstones).
/// 5. Remove entry from ObjectMap if present (Req 4.2).
/// 6. Record tombstone in collection_meta (Req 4.2, 4.4).
/// 7. Clean up field_meta for all paths prefixed by the collection entry path.
/// 8. Advance Lamport clock.
pub fn applyDelete(
    crdt_state: *CrdtState,
    gpa: Allocator,
    arena: Allocator,
    doc: *std.json.ObjectMap,
    path_str: []const u8,
    id: []const u8,
    timestamp: u64,
    peer_id: []const u8,
) OpError!OpResult {
    // Strip leading slash.
    const effective = if (path_str.len > 0 and path_str[0] == '/') path_str[1..] else path_str;
    if (effective.len == 0) return error.InvalidPath;
    if (id.len == 0) return error.InvalidPath;

    // Validate it targets a known collection.
    if (!isKnownCollection(effective)) return error.PathSegmentNotFound;

    // Resolve collection to the ObjectMap (e.g. doc["nodes"]).
    const collection_ptr = doc.getPtr(effective) orelse return error.PathSegmentNotFound;
    if (collection_ptr.* != .object) return error.PathSegmentNotObject;
    const collection_map: *std.json.ObjectMap = &collection_ptr.object;

    // Build collection_meta key: "collection/id" (e.g. "nodes/n1").
    const col_key = std.fmt.allocPrint(arena, "{s}/{s}", .{ effective, id }) catch
        return error.OutOfMemory;

    // Check existing tombstone — if already tombstoned with higher ts, keep existing (LWW on tombstones).
    if (crdt_state.collection_meta.get(col_key)) |entry| {
        if (entry.tombstone) |existing_tombstone| {
            if (existing_tombstone.timestamp >= timestamp) {
                // Existing tombstone is same or higher — keep it, discard this delete.
                // Still advance clock for causal consistency.
                crdt_state.advanceClock(timestamp);
                return .discarded;
            }
        }
    }

    // Remove entry from ObjectMap if present (Req 4.2).
    // If not present, that's fine — idempotent delete (Req 4.4).
    _ = collection_map.orderedRemove(id);

    // Record tombstone in collection_meta (Req 4.2, 4.4).
    const peer_id_owned = arena.dupe(u8, peer_id) catch return error.OutOfMemory;
    crdt_state.collection_meta.put(gpa, col_key, .{
        .tombstone = .{ .timestamp = timestamp, .peer_id = peer_id_owned },
    }) catch return error.OutOfMemory;

    // Clean up field_meta for all paths prefixed by "collection/id/" (e.g. "nodes/n1/").
    const prefix = std.fmt.allocPrint(arena, "{s}/", .{col_key}) catch return error.OutOfMemory;
    var keys_to_remove: std.ArrayList([]const u8) = .empty;
    defer keys_to_remove.deinit(gpa);

    var it = crdt_state.field_meta.iterator();
    while (it.next()) |field_entry| {
        if (std.mem.startsWith(u8, field_entry.key_ptr.*, prefix)) {
            keys_to_remove.append(gpa, field_entry.key_ptr.*) catch return error.OutOfMemory;
        }
    }
    for (keys_to_remove.items) |key| {
        _ = crdt_state.field_meta.remove(key);
    }

    // Advance the Lamport clock on remote Op receipt (Req 11.2).
    crdt_state.advanceClock(timestamp);

    return .applied;
}

/// Check if a collection name is one of the known OR-Set collections.
fn isKnownCollection(name: []const u8) bool {
    return std.mem.eql(u8, name, "nodes") or
        std.mem.eql(u8, name, "connectors") or
        std.mem.eql(u8, name, "groups");
}

// ── Unit Tests ──────────────────────────────────────────────────────────────

const testing = std.testing;

fn setupTestEngine() !struct {
    parsed: std.json.Parsed(std.json.Value),
    crdt_state: CrdtState,

    const Self = @This();
    pub fn deinit(self: *Self) void {
        self.crdt_state.deinit(testing.allocator);
        self.parsed.deinit();
    }
    pub fn doc(self: *Self) *std.json.ObjectMap {
        return &self.parsed.value.object;
    }
    pub fn arena(self: *Self) Allocator {
        return self.parsed.arena.allocator();
    }
} {
    const json =
        \\{"nodes":{"n1":{"id":"n1","bounds":{"x":10,"y":20},"type":"rect"}},"connectors":{},"groups":{}}
    ;
    var parsed = try std.json.parseFromSlice(std.json.Value, testing.allocator, json, .{});
    var state = CrdtState.init();
    const arena_alloc = parsed.arena.allocator();
    try state.initFromDocument(testing.allocator, arena_alloc, &parsed.value.object);
    return .{ .parsed = parsed, .crdt_state = state };
}

test "applySet: LWW win — higher timestamp overwrites value" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Current field_meta for nodes/n1/bounds/x has ts=0, peer="_init".
    // Apply set with ts=5, peer="peer-a" → should win.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 42 },
        5,
        "peer-a",
    );
    try testing.expect(result == .applied);

    // Verify the value was updated in the document.
    const bounds = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object;
    const x_val = bounds.get("x").?;
    try testing.expectEqual(@as(i64, 42), x_val.integer);

    // Verify FieldMeta was updated.
    const meta = ctx.crdt_state.field_meta.get("nodes/n1/bounds/x").?;
    try testing.expectEqual(@as(u64, 5), meta.timestamp);
    try testing.expectEqualStrings("peer-a", meta.peer_id);
}

test "applySet: LWW lose — lower timestamp discards silently" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // First apply a set at ts=10 to establish a higher baseline.
    _ = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 100 },
        10,
        "peer-a",
    );

    // Now try to set with ts=5 — should lose.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 999 },
        5,
        "peer-b",
    );
    try testing.expect(result == .discarded);

    // Value should remain 100 from the first set.
    const bounds = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object;
    const x_val = bounds.get("x").?;
    try testing.expectEqual(@as(i64, 100), x_val.integer);
}

test "applySet: LWW tiebreaker — equal timestamp, higher peer wins" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Apply with ts=5, peer="peer-a"
    _ = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 10 },
        5,
        "peer-a",
    );

    // Apply with ts=5, peer="peer-z" (lexicographically higher) → should win.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 77 },
        5,
        "peer-z",
    );
    try testing.expect(result == .applied);

    const bounds = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object;
    try testing.expectEqual(@as(i64, 77), bounds.get("x").?.integer);

    // Verify meta updated to peer-z
    const meta = ctx.crdt_state.field_meta.get("nodes/n1/bounds/x").?;
    try testing.expectEqualStrings("peer-z", meta.peer_id);
}

test "applySet: LWW tiebreaker — equal timestamp, lower peer loses" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Establish ts=5, peer="peer-z"
    _ = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 50 },
        5,
        "peer-z",
    );

    // Apply with ts=5, peer="peer-a" (lower) → should lose.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 999 },
        5,
        "peer-a",
    );
    try testing.expect(result == .discarded);
    const bounds = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object;
    try testing.expectEqual(@as(i64, 50), bounds.get("x").?.integer);
}

test "applySet: tombstoned parent — discard silently (Req 4.6)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Manually tombstone nodes/n1 in collection_meta.
    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 10, .peer_id = "peer-del" },
    });

    // Attempt to set a field inside the tombstoned entry.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 999 },
        15,
        "peer-a",
    );
    try testing.expect(result == .discarded);
}

test "applySet: parent entry not found — reject with error (Req 4.7)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Try to set a field on a non-existent node (no collection_meta entry at all).
    const result = applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/nonexistent/bounds/x",
        .{ .integer = 1 },
        5,
        "peer-a",
    );
    try testing.expectError(error.ParentNotFound, result);
}

test "applySet: new field creation (field not yet in document)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Set a new field "color" on nodes/n1 that doesn't exist yet.
    const result = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/color",
        .{ .string = "red" },
        3,
        "peer-a",
    );
    try testing.expect(result == .applied);

    // Verify field was created.
    const n1 = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object;
    const color = n1.get("color").?;
    try testing.expectEqualStrings("red", color.string);

    // Verify FieldMeta was created.
    const meta = ctx.crdt_state.field_meta.get("nodes/n1/color").?;
    try testing.expectEqual(@as(u64, 3), meta.timestamp);
}

test "applySet: advances Lamport clock on apply" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    try testing.expectEqual(@as(u64, 0), ctx.crdt_state.clock);

    _ = try applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 1 },
        10,
        "peer-a",
    );

    // Clock should advance to max(0, 10) + 1 = 11.
    try testing.expectEqual(@as(u64, 11), ctx.crdt_state.clock);
}

test "applySet: invalid path returns error" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "",
        .{ .integer = 1 },
        1,
        "peer-a",
    );
    try testing.expectError(error.InvalidPath, result);
}

// ── applyInsert Unit Tests ──────────────────────────────────────────────────

test "applyInsert: fresh insert adds entry to collection (Req 4.1)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Insert a new node "n2" into the "nodes" collection.
    const value_json =
        \\{"id":"n2","type":"circle","bounds":{"x":100,"y":200}}
    ;
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, value_json, .{});
    defer parsed_val.deinit();

    const result = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n2",
        parsed_val.value,
        43,
        "peer-abc",
    );
    try testing.expect(result == .applied);

    // Verify entry exists in collection.
    const nodes = &ctx.doc().getPtr("nodes").?.object;
    const n2 = nodes.get("n2").?;
    try testing.expect(n2 == .object);
    try testing.expectEqualStrings("circle", n2.object.get("type").?.string);

    // Verify collection_meta marks entry as live.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/n2").?;
    try testing.expect(col_entry.tombstone == null);

    // Verify field_meta was initialized with op timestamp.
    const meta = ctx.crdt_state.field_meta.get("nodes/n2/type").?;
    try testing.expectEqual(@as(u64, 43), meta.timestamp);
    try testing.expectEqualStrings("peer-abc", meta.peer_id);
}

test "applyInsert: duplicate insert on live entry is idempotent — discarded" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // "n1" already exists and is live from setupTestEngine.
    const value_json =
        \\{"id":"n1","type":"rect","bounds":{"x":10,"y":20}}
    ;
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, value_json, .{});
    defer parsed_val.deinit();

    const result = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        parsed_val.value,
        50,
        "peer-b",
    );
    try testing.expect(result == .discarded);
}

test "applyInsert: tombstoned entry with tombstone.ts >= op.ts — discard (Req 4.3)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Manually tombstone nodes/n1 with ts=20.
    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 20, .peer_id = "peer-del" },
    });

    const value_json =
        \\{"id":"n1","type":"rect"}
    ;
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, value_json, .{});
    defer parsed_val.deinit();

    // Try to insert with ts=15 (lower than tombstone ts=20) → discard.
    const result1 = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        parsed_val.value,
        15,
        "peer-a",
    );
    try testing.expect(result1 == .discarded);

    // Try to insert with ts=20 (equal to tombstone ts=20) → discard.
    const result2 = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        parsed_val.value,
        20,
        "peer-a",
    );
    try testing.expect(result2 == .discarded);
}

test "applyInsert: tombstoned entry with tombstone.ts < op.ts — add-wins (Req 4.3)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Remove n1 from the document to simulate a deleted entry.
    _ = ctx.doc().getPtr("nodes").?.object.orderedRemove("n1");

    // Tombstone nodes/n1 with ts=10.
    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 10, .peer_id = "peer-del" },
    });

    const value_json =
        \\{"id":"n1","type":"star","bounds":{"x":5,"y":6}}
    ;
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, value_json, .{});
    defer parsed_val.deinit();

    // Insert with ts=15 (higher than tombstone ts=10) → add-wins.
    const result = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        parsed_val.value,
        15,
        "peer-revive",
    );
    try testing.expect(result == .applied);

    // Verify entry exists in collection again.
    const nodes = &ctx.doc().getPtr("nodes").?.object;
    const n1 = nodes.get("n1").?;
    try testing.expectEqualStrings("star", n1.object.get("type").?.string);

    // Verify tombstone was cleared.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/n1").?;
    try testing.expect(col_entry.tombstone == null);

    // Verify field_meta was initialized with revive timestamp.
    const meta = ctx.crdt_state.field_meta.get("nodes/n1/type").?;
    try testing.expectEqual(@as(u64, 15), meta.timestamp);
    try testing.expectEqualStrings("peer-revive", meta.peer_id);
}

test "applyInsert: invalid path — empty" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "",
        "n2",
        .null,
        5,
        "peer-a",
    );
    try testing.expectError(error.InvalidPath, result);
}

test "applyInsert: invalid path — unknown collection" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/unknown",
        "x1",
        .null,
        5,
        "peer-a",
    );
    try testing.expectError(error.PathSegmentNotFound, result);
}

test "applyInsert: empty id returns InvalidPath" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "",
        .null,
        5,
        "peer-a",
    );
    try testing.expectError(error.InvalidPath, result);
}

test "applyInsert: advances Lamport clock on apply" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    try testing.expectEqual(@as(u64, 0), ctx.crdt_state.clock);

    const value_json =
        \\{"id":"n2","type":"rect"}
    ;
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, value_json, .{});
    defer parsed_val.deinit();

    _ = try applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n2",
        parsed_val.value,
        25,
        "peer-a",
    );

    // Clock should advance to max(0, 25) + 1 = 26.
    try testing.expectEqual(@as(u64, 26), ctx.crdt_state.clock);
}

// ── applyDelete Unit Tests ──────────────────────────────────────────────────

test "applyDelete: removes existing entry and records tombstone (Req 4.2)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // "n1" exists from setupTestEngine.
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        44,
        "peer-def",
    );
    try testing.expect(result == .applied);

    // Verify entry removed from document.
    const nodes = &ctx.doc().getPtr("nodes").?.object;
    try testing.expect(nodes.get("n1") == null);

    // Verify tombstone was recorded in collection_meta.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/n1").?;
    try testing.expect(col_entry.tombstone != null);
    try testing.expectEqual(@as(u64, 44), col_entry.tombstone.?.timestamp);
    try testing.expectEqualStrings("peer-def", col_entry.tombstone.?.peer_id);
}

test "applyDelete: idempotent delete on non-existent entry records tombstone (Req 4.4)" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Delete a node that doesn't exist in the document or collection_meta.
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "nonexistent",
        10,
        "peer-a",
    );
    try testing.expect(result == .applied);

    // Verify tombstone was recorded even though entry didn't exist.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/nonexistent").?;
    try testing.expect(col_entry.tombstone != null);
    try testing.expectEqual(@as(u64, 10), col_entry.tombstone.?.timestamp);
    try testing.expectEqualStrings("peer-a", col_entry.tombstone.?.peer_id);
}

test "applyDelete: existing tombstone with higher ts — keep existing, discard" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // Remove n1 from document to simulate it's already gone.
    _ = ctx.doc().getPtr("nodes").?.object.orderedRemove("n1");

    // Manually tombstone with ts=50.
    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 50, .peer_id = "peer-original" },
    });

    // Try to delete with ts=30 (lower) — should discard and keep existing tombstone.
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        30,
        "peer-b",
    );
    try testing.expect(result == .discarded);

    // Verify original tombstone preserved.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/n1").?;
    try testing.expectEqual(@as(u64, 50), col_entry.tombstone.?.timestamp);
    try testing.expectEqualStrings("peer-original", col_entry.tombstone.?.peer_id);
}

test "applyDelete: existing tombstone with equal ts — keep existing, discard" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    _ = ctx.doc().getPtr("nodes").?.object.orderedRemove("n1");

    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 20, .peer_id = "peer-first" },
    });

    // Delete with same ts=20 — discard (existing wins on tie).
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        20,
        "peer-second",
    );
    try testing.expect(result == .discarded);
}

test "applyDelete: existing tombstone with lower ts — new tombstone wins" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    _ = ctx.doc().getPtr("nodes").?.object.orderedRemove("n1");

    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 10, .peer_id = "peer-old" },
    });

    // Delete with ts=25 (higher) — new tombstone should win.
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        25,
        "peer-new",
    );
    try testing.expect(result == .applied);

    // Verify new tombstone recorded.
    const col_entry = ctx.crdt_state.collection_meta.get("nodes/n1").?;
    try testing.expectEqual(@as(u64, 25), col_entry.tombstone.?.timestamp);
    try testing.expectEqualStrings("peer-new", col_entry.tombstone.?.peer_id);
}

test "applyDelete: cleans up field_meta for all paths under deleted entry" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    // After setupTestEngine, field_meta should have entries for nodes/n1/*
    // (e.g. nodes/n1/id, nodes/n1/bounds/x, nodes/n1/bounds/y, nodes/n1/type).
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/bounds/x") != null);
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/bounds/y") != null);
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/type") != null);

    // Delete n1.
    const result = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        44,
        "peer-def",
    );
    try testing.expect(result == .applied);

    // All field_meta entries under "nodes/n1/" should be removed.
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/bounds/x") == null);
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/bounds/y") == null);
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/type") == null);
    try testing.expect(ctx.crdt_state.field_meta.get("nodes/n1/id") == null);
}

test "applyDelete: advances Lamport clock" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    try testing.expectEqual(@as(u64, 0), ctx.crdt_state.clock);

    _ = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        30,
        "peer-a",
    );

    // Clock should advance to max(0, 30) + 1 = 31.
    try testing.expectEqual(@as(u64, 31), ctx.crdt_state.clock);
}

test "applyDelete: invalid path — empty" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "",
        "n1",
        5,
        "peer-a",
    );
    try testing.expectError(error.InvalidPath, result);
}

test "applyDelete: invalid path — unknown collection" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/unknown",
        "x1",
        5,
        "peer-a",
    );
    try testing.expectError(error.PathSegmentNotFound, result);
}

test "applyDelete: empty id returns InvalidPath" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    const result = applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "",
        5,
        "peer-a",
    );
    try testing.expectError(error.InvalidPath, result);
}

test "applyDelete: discarded delete still advances clock" {
    var ctx = try setupTestEngine();
    defer ctx.deinit();

    _ = ctx.doc().getPtr("nodes").?.object.orderedRemove("n1");

    const col_key = try ctx.arena().dupe(u8, "nodes/n1");
    try ctx.crdt_state.collection_meta.put(testing.allocator, col_key, .{
        .tombstone = .{ .timestamp = 50, .peer_id = "peer-x" },
    });

    try testing.expectEqual(@as(u64, 0), ctx.crdt_state.clock);

    // Delete with lower ts — discarded, but clock should still advance.
    _ = try applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        20,
        "peer-b",
    );

    // Clock advances to max(0, 20) + 1 = 21.
    try testing.expectEqual(@as(u64, 21), ctx.crdt_state.clock);
}
