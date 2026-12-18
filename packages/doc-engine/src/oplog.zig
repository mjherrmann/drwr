//! Op_Log: append-only ring buffer of locally-originated Ops for undo/redo.
//! Validates: Requirements 7.1, 7.2, 7.3, 7.4, 7.5.

const std = @import("std");
const Allocator = std.mem.Allocator;
const crdt = @import("crdt.zig");
const ops = @import("ops.zig");
const path_mod = @import("path.zig");

pub const OpKind = enum {
    set,
    insert,
    delete,
};

/// A single entry in the Op_Log. Stores enough info to generate an inverse Op.
pub const OpLogEntry = struct {
    kind: OpKind,
    /// Path (e.g. "/nodes/n1/bounds/x" for set, "/nodes" for insert/delete).
    path: []const u8,
    /// For insert/delete: the entry id.
    id: ?[]const u8,
    /// For set: old value before the op. For delete: full record value.
    /// After undo (on redo stack): swapped to hold the "forward" value.
    prev_value: ?std.json.Value,
    /// Lamport timestamp of the original Op.
    timestamp: u64,
};

pub const DEFAULT_MAX_ENTRIES: usize = 200;

/// Append-only ring buffer of locally-originated Ops.
/// Supports undo (pop last, generate inverse) and redo (re-apply original).
pub const OpLog = struct {
    /// Ring buffer storage.
    entries: []?OpLogEntry,
    /// Max capacity (entries.len).
    max_entries: usize,
    /// Index of next write position (wraps around).
    write_pos: usize,
    /// Number of valid entries currently in the buffer (≤ max_entries).
    count: usize,
    /// Redo stack: entries popped by undo, available for redo.
    redo_stack: std.ArrayList(OpLogEntry),
    /// Allocator for internal structures.
    gpa: Allocator,
    /// Serialization buffer for returning Op JSON from undo/redo.
    out_buf: ?[]u8,

    const Self = @This();

    pub fn init(gpa: Allocator, max_entries: usize) Allocator.Error!Self {
        const cap = if (max_entries == 0) DEFAULT_MAX_ENTRIES else max_entries;
        const entries = try gpa.alloc(?OpLogEntry, cap);
        @memset(entries, null);
        return .{
            .entries = entries,
            .max_entries = cap,
            .write_pos = 0,
            .count = 0,
            .redo_stack = .empty,
            .gpa = gpa,
            .out_buf = null,
        };
    }

    pub fn deinit(self: *Self) void {
        self.clearOutBuf();
        self.redo_stack.deinit(self.gpa);
        self.gpa.free(self.entries);
        self.* = undefined;
    }

    fn clearOutBuf(self: *Self) void {
        if (self.out_buf) |buf| {
            self.gpa.free(buf);
            self.out_buf = null;
        }
    }

    /// Append a new entry to the log. Overwrites oldest if full (ring).
    /// Clears the redo stack (new local Op invalidates redo history).
    pub fn push(self: *Self, entry: OpLogEntry) void {
        self.entries[self.write_pos] = entry;
        self.write_pos = (self.write_pos + 1) % self.max_entries;
        if (self.count < self.max_entries) {
            self.count += 1;
        }
        // New local Op invalidates the redo stack.
        self.redo_stack.clearRetainingCapacity();
    }

    /// Pop the most recent entry from the log (for undo).
    /// Returns null if the log is empty.
    fn popLast(self: *Self) ?OpLogEntry {
        if (self.count == 0) return null;
        const idx = if (self.write_pos == 0) self.max_entries - 1 else self.write_pos - 1;
        const entry = self.entries[idx] orelse return null;
        self.entries[idx] = null;
        self.write_pos = idx;
        self.count -= 1;
        return entry;
    }

    /// Internal push that does NOT clear the redo stack. Used by redo.
    fn pushInternal(self: *Self, entry: OpLogEntry) void {
        self.entries[self.write_pos] = entry;
        self.write_pos = (self.write_pos + 1) % self.max_entries;
        if (self.count < self.max_entries) {
            self.count += 1;
        }
    }

    /// Perform undo: pop last entry, generate inverse Op, apply it.
    /// Returns serialized inverse Op JSON (valid until next undo/redo call).
    /// Returns null if nothing to undo.
    /// Validates: Requirements 7.2, 7.3, 7.4.
    pub fn undo(
        self: *Self,
        crdt_state: *crdt.CrdtState,
        gpa: Allocator,
        arena: Allocator,
        doc: *std.json.ObjectMap,
    ) ?[]const u8 {
        self.clearOutBuf();
        var entry = self.popLast() orelse return null;

        // For set: capture current value at path BEFORE applying inverse.
        // This becomes the "forward value" needed for redo.
        var redo_value: ?std.json.Value = null;
        if (entry.kind == .set) {
            redo_value = getCurrentValue(doc, entry.path);
        }

        // Generate inverse Op with clock + 1 (Req 7.3).
        const new_ts = crdt_state.incrementClock();
        const peer_id = crdt_state.peer_id;

        const json: ?[]u8 = switch (entry.kind) {
            .set => blk: {
                const value = entry.prev_value orelse .null;
                _ = ops.applySet(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    value,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "set", entry.path, null, value, new_ts, peer_id);
            },
            .insert => blk: {
                const id = entry.id orelse break :blk null;
                _ = ops.applyDelete(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    id,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "delete", entry.path, id, null, new_ts, peer_id);
            },
            .delete => blk: {
                const id = entry.id orelse break :blk null;
                const value = entry.prev_value orelse .null;
                _ = ops.applyInsert(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    id,
                    value,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "insert", entry.path, id, value, new_ts, peer_id);
            },
        };

        if (json) |j| {
            self.out_buf = j;
            // For set: swap prev_value to hold the forward value for redo.
            if (entry.kind == .set) {
                entry.prev_value = redo_value;
            }
            self.redo_stack.append(self.gpa, entry) catch {};
            return self.out_buf;
        }
        return null;
    }

    /// Perform redo: re-apply the original Op with clock + 1.
    /// Returns serialized Op JSON (valid until next undo/redo call).
    /// Returns null if nothing to redo.
    /// Validates: Requirement 7.5.
    pub fn redo(
        self: *Self,
        crdt_state: *crdt.CrdtState,
        gpa: Allocator,
        arena: Allocator,
        doc: *std.json.ObjectMap,
    ) ?[]const u8 {
        self.clearOutBuf();
        if (self.redo_stack.items.len == 0) return null;
        var entry = self.redo_stack.pop() orelse return null;

        // For set redo: capture current value BEFORE applying (for future undo).
        var undo_value: ?std.json.Value = null;
        if (entry.kind == .set) {
            undo_value = getCurrentValue(doc, entry.path);
        }

        // Re-apply original Op with new timestamp (Req 7.5).
        const new_ts = crdt_state.incrementClock();
        const peer_id = crdt_state.peer_id;

        const json: ?[]u8 = switch (entry.kind) {
            .set => blk: {
                // entry.prev_value holds the "forward value" (swapped during undo).
                const value = entry.prev_value orelse .null;
                _ = ops.applySet(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    value,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "set", entry.path, null, value, new_ts, peer_id);
            },
            .insert => blk: {
                // Redo insert: re-insert with original value.
                const id = entry.id orelse break :blk null;
                const value = entry.prev_value orelse .null;
                _ = ops.applyInsert(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    id,
                    value,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "insert", entry.path, id, value, new_ts, peer_id);
            },
            .delete => blk: {
                // Redo delete: re-delete with original id.
                const id = entry.id orelse break :blk null;
                _ = ops.applyDelete(
                    crdt_state,
                    gpa,
                    arena,
                    doc,
                    entry.path,
                    id,
                    new_ts,
                    peer_id,
                ) catch break :blk null;
                break :blk serializeOp(gpa, "delete", entry.path, id, null, new_ts, peer_id);
            },
        };

        if (json) |j| {
            self.out_buf = j;
            // Swap prev_value back to "old value" for future undo.
            if (entry.kind == .set) {
                entry.prev_value = undo_value;
            }
            // Push back onto undo log without clearing redo stack.
            self.pushInternal(entry);
            return self.out_buf;
        }
        return null;
    }

    /// Return number of entries available for undo.
    pub fn undoCount(self: *const Self) usize {
        return self.count;
    }

    /// Return number of entries available for redo.
    pub fn redoCount(self: *const Self) usize {
        return self.redo_stack.items.len;
    }
};

// ── Helpers ─────────────────────────────────────────────────────────────────

/// Read the current value at a document path. Returns null if path doesn't resolve.
fn getCurrentValue(doc: *std.json.ObjectMap, path_str: []const u8) ?std.json.Value {
    const resolved = path_mod.resolvePath(doc, path_str) catch return null;
    return resolved.parent.get(resolved.key);
}

/// Serialize an Op as a JSON object string. Caller owns returned memory.
fn serializeOp(
    gpa: Allocator,
    kind: []const u8,
    path_str: []const u8,
    id: ?[]const u8,
    value: ?std.json.Value,
    ts: u64,
    peer_id: []const u8,
) ?[]u8 {
    var buf: std.ArrayList(u8) = .empty;

    buf.appendSlice(gpa, "{\"op\":\"") catch return cleanupNull(&buf, gpa);
    buf.appendSlice(gpa, kind) catch return cleanupNull(&buf, gpa);
    buf.appendSlice(gpa, "\",\"path\":\"") catch return cleanupNull(&buf, gpa);
    appendJsonEscaped(&buf, gpa, path_str) catch return cleanupNull(&buf, gpa);
    buf.append(gpa, '"') catch return cleanupNull(&buf, gpa);

    if (id) |id_str| {
        buf.appendSlice(gpa, ",\"id\":\"") catch return cleanupNull(&buf, gpa);
        appendJsonEscaped(&buf, gpa, id_str) catch return cleanupNull(&buf, gpa);
        buf.append(gpa, '"') catch return cleanupNull(&buf, gpa);
    }

    if (value) |val| {
        buf.appendSlice(gpa, ",\"value\":") catch return cleanupNull(&buf, gpa);
        appendJsonValue(&buf, gpa, val) catch return cleanupNull(&buf, gpa);
    }

    buf.appendSlice(gpa, ",\"ts\":") catch return cleanupNull(&buf, gpa);
    var ts_buf: [20]u8 = undefined;
    const ts_str = std.fmt.bufPrint(&ts_buf, "{d}", .{ts}) catch return cleanupNull(&buf, gpa);
    buf.appendSlice(gpa, ts_str) catch return cleanupNull(&buf, gpa);

    buf.appendSlice(gpa, ",\"peer\":\"") catch return cleanupNull(&buf, gpa);
    appendJsonEscaped(&buf, gpa, peer_id) catch return cleanupNull(&buf, gpa);
    buf.appendSlice(gpa, "\"}") catch return cleanupNull(&buf, gpa);

    return buf.toOwnedSlice(gpa) catch {
        buf.deinit(gpa);
        return null;
    };
}

fn cleanupNull(buf: *std.ArrayList(u8), gpa: Allocator) ?[]u8 {
    buf.deinit(gpa);
    return null;
}

fn appendJsonEscaped(buf: *std.ArrayList(u8), gpa: Allocator, str: []const u8) Allocator.Error!void {
    for (str) |c| {
        switch (c) {
            '"' => try buf.appendSlice(gpa, "\\\""),
            '\\' => try buf.appendSlice(gpa, "\\\\"),
            '\n' => try buf.appendSlice(gpa, "\\n"),
            '\r' => try buf.appendSlice(gpa, "\\r"),
            '\t' => try buf.appendSlice(gpa, "\\t"),
            else => try buf.append(gpa, c),
        }
    }
}

fn appendJsonValue(buf: *std.ArrayList(u8), gpa: Allocator, value: std.json.Value) Allocator.Error!void {
    switch (value) {
        .null => try buf.appendSlice(gpa, "null"),
        .bool => |b| try buf.appendSlice(gpa, if (b) "true" else "false"),
        .integer => |i| {
            var num_buf: [20]u8 = undefined;
            const s = std.fmt.bufPrint(&num_buf, "{d}", .{i}) catch return error.OutOfMemory;
            try buf.appendSlice(gpa, s);
        },
        .float => |f| {
            var num_buf: [32]u8 = undefined;
            const s = std.fmt.bufPrint(&num_buf, "{d}", .{f}) catch return error.OutOfMemory;
            try buf.appendSlice(gpa, s);
        },
        .string => |s| {
            try buf.append(gpa, '"');
            try appendJsonEscaped(buf, gpa, s);
            try buf.append(gpa, '"');
        },
        .array => |arr| {
            try buf.append(gpa, '[');
            for (arr.items, 0..) |item, i| {
                if (i > 0) try buf.append(gpa, ',');
                try appendJsonValue(buf, gpa, item);
            }
            try buf.append(gpa, ']');
        },
        .object => |obj| {
            try buf.append(gpa, '{');
            var it = obj.iterator();
            var first = true;
            while (it.next()) |entry| {
                if (!first) try buf.append(gpa, ',');
                first = false;
                try buf.append(gpa, '"');
                try appendJsonEscaped(buf, gpa, entry.key_ptr.*);
                try buf.appendSlice(gpa, "\":");
                try appendJsonValue(buf, gpa, entry.value_ptr.*);
            }
            try buf.append(gpa, '}');
        },
        .number_string => |s| try buf.appendSlice(gpa, s),
    }
}

// ── Unit Tests ──────────────────────────────────────────────────────────────

const testing = std.testing;

fn setupTestDoc() !struct {
    parsed: std.json.Parsed(std.json.Value),
    crdt_state: crdt.CrdtState,

    const ST = @This();
    pub fn deinit(self: *ST) void {
        self.crdt_state.deinit(testing.allocator);
        self.parsed.deinit();
    }
    pub fn doc(self: *ST) *std.json.ObjectMap {
        return &self.parsed.value.object;
    }
    pub fn arena(self: *ST) Allocator {
        return self.parsed.arena.allocator();
    }
} {
    const json =
        \\{"nodes":{"n1":{"id":"n1","type":"rect","bounds":{"x":10,"y":20}}},"connectors":{},"groups":{}}
    ;
    var parsed = try std.json.parseFromSlice(std.json.Value, testing.allocator, json, .{});
    var state = crdt.CrdtState.init();
    const arena_alloc = parsed.arena.allocator();
    try state.initFromDocument(testing.allocator, arena_alloc, &parsed.value.object);
    state.peer_id = "local-peer";
    return .{ .parsed = parsed, .crdt_state = state };
}

test "OpLog: push and ring buffer overflow" {
    var log = try OpLog.init(testing.allocator, 3);
    defer log.deinit();

    try testing.expectEqual(@as(usize, 0), log.undoCount());

    log.push(.{ .kind = .set, .path = "/a", .id = null, .prev_value = null, .timestamp = 1 });
    log.push(.{ .kind = .set, .path = "/b", .id = null, .prev_value = null, .timestamp = 2 });
    log.push(.{ .kind = .set, .path = "/c", .id = null, .prev_value = null, .timestamp = 3 });
    try testing.expectEqual(@as(usize, 3), log.undoCount());

    // 4th push overwrites oldest (ring).
    log.push(.{ .kind = .set, .path = "/d", .id = null, .prev_value = null, .timestamp = 4 });
    try testing.expectEqual(@as(usize, 3), log.undoCount());

    // Pop should return most recent first.
    const e1 = log.popLast().?;
    try testing.expectEqualStrings("/d", e1.path);
    const e2 = log.popLast().?;
    try testing.expectEqualStrings("/c", e2.path);
    const e3 = log.popLast().?;
    try testing.expectEqualStrings("/b", e3.path);
    // Oldest ("/a") was overwritten, so nothing left.
    try testing.expect(log.popLast() == null);
}

test "OpLog: undo set restores previous value" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Simulate a local set: change x from 10 to 42.
    _ = try ops.applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 42 },
        5,
        "local-peer",
    );

    // Log it with prev_value = 10 (old value).
    log.push(.{
        .kind = .set,
        .path = "/nodes/n1/bounds/x",
        .id = null,
        .prev_value = .{ .integer = 10 },
        .timestamp = 5,
    });

    // Undo: should restore x to 10.
    const json = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    try testing.expect(json != null);

    // Verify x is back to 10.
    const x = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object.get("x").?;
    try testing.expectEqual(@as(i64, 10), x.integer);

    // Verify JSON contains the inverse op.
    try testing.expect(std.mem.indexOf(u8, json.?, "\"op\":\"set\"") != null);
    try testing.expect(std.mem.indexOf(u8, json.?, "\"value\":10") != null);
}

test "OpLog: undo insert generates delete" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Insert a node n2.
    const val_json = "{\"id\":\"n2\",\"type\":\"circle\"}";
    var parsed_val = try std.json.parseFromSlice(std.json.Value, testing.allocator, val_json, .{});
    defer parsed_val.deinit();

    _ = try ops.applyInsert(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n2",
        parsed_val.value,
        10,
        "local-peer",
    );

    // Log the insert.
    log.push(.{
        .kind = .insert,
        .path = "/nodes",
        .id = "n2",
        .prev_value = null,
        .timestamp = 10,
    });

    // Undo: should delete n2.
    const json = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    try testing.expect(json != null);

    // Verify n2 is gone.
    const nodes = &ctx.doc().getPtr("nodes").?.object;
    try testing.expect(nodes.get("n2") == null);

    // Verify JSON is a delete op.
    try testing.expect(std.mem.indexOf(u8, json.?, "\"op\":\"delete\"") != null);
    try testing.expect(std.mem.indexOf(u8, json.?, "\"id\":\"n2\"") != null);
}

test "OpLog: undo delete generates insert with prev_value" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Capture the current node value for prev_value.
    const n1_val = ctx.doc().getPtr("nodes").?.object.get("n1").?;

    // Delete node n1.
    _ = try ops.applyDelete(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes",
        "n1",
        15,
        "local-peer",
    );

    // Log the delete with prev_value = full record.
    log.push(.{
        .kind = .delete,
        .path = "/nodes",
        .id = "n1",
        .prev_value = n1_val,
        .timestamp = 15,
    });

    // Undo: should re-insert n1 with original value.
    const json = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    try testing.expect(json != null);

    // Verify n1 is back.
    const nodes = &ctx.doc().getPtr("nodes").?.object;
    try testing.expect(nodes.get("n1") != null);
    try testing.expectEqualStrings("rect", nodes.get("n1").?.object.get("type").?.string);

    // Verify JSON is an insert op.
    try testing.expect(std.mem.indexOf(u8, json.?, "\"op\":\"insert\"") != null);
    try testing.expect(std.mem.indexOf(u8, json.?, "\"id\":\"n1\"") != null);
}

test "OpLog: redo after undo restores the original value" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Set x from 10 to 42.
    _ = try ops.applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 42 },
        5,
        "local-peer",
    );
    log.push(.{
        .kind = .set,
        .path = "/nodes/n1/bounds/x",
        .id = null,
        .prev_value = .{ .integer = 10 },
        .timestamp = 5,
    });

    // Undo → x = 10.
    _ = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    const x_after_undo = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object.get("x").?;
    try testing.expectEqual(@as(i64, 10), x_after_undo.integer);

    // Redo → x = 42 again.
    const json = log.redo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    try testing.expect(json != null);
    const x_after_redo = ctx.doc().getPtr("nodes").?.object.getPtr("n1").?.object.getPtr("bounds").?.object.get("x").?;
    try testing.expectEqual(@as(i64, 42), x_after_redo.integer);

    // Verify JSON is a set op with value 42.
    try testing.expect(std.mem.indexOf(u8, json.?, "\"op\":\"set\"") != null);
    try testing.expect(std.mem.indexOf(u8, json.?, "\"value\":42") != null);
}

test "OpLog: new push clears redo stack" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Set x, undo, then push a new op → redo should be cleared.
    _ = try ops.applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 42 },
        5,
        "local-peer",
    );
    log.push(.{
        .kind = .set,
        .path = "/nodes/n1/bounds/x",
        .id = null,
        .prev_value = .{ .integer = 10 },
        .timestamp = 5,
    });

    _ = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc());
    try testing.expectEqual(@as(usize, 1), log.redoCount());

    // New push clears redo.
    log.push(.{
        .kind = .set,
        .path = "/nodes/n1/bounds/y",
        .id = null,
        .prev_value = .{ .integer = 20 },
        .timestamp = 99,
    });
    try testing.expectEqual(@as(usize, 0), log.redoCount());
}

test "OpLog: undo on empty returns null" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    try testing.expect(log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc()) == null);
}

test "OpLog: redo on empty returns null" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    try testing.expect(log.redo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc()) == null);
}

test "OpLog: undo uses clock+1 (Req 7.3)" {
    var ctx = try setupTestDoc();
    defer ctx.deinit();
    var log = try OpLog.init(testing.allocator, DEFAULT_MAX_ENTRIES);
    defer log.deinit();

    // Set clock to 10.
    ctx.crdt_state.clock = 10;

    _ = try ops.applySet(
        &ctx.crdt_state,
        testing.allocator,
        ctx.arena(),
        ctx.doc(),
        "/nodes/n1/bounds/x",
        .{ .integer = 42 },
        11,
        "local-peer",
    );
    log.push(.{
        .kind = .set,
        .path = "/nodes/n1/bounds/x",
        .id = null,
        .prev_value = .{ .integer = 10 },
        .timestamp = 11,
    });

    const json = log.undo(&ctx.crdt_state, testing.allocator, ctx.arena(), ctx.doc()).?;
    // Clock was 12 after apply (advanced), undo increments → 13.
    try testing.expect(std.mem.indexOf(u8, json, "\"ts\":13") != null);
}

test "OpLog: default capacity is 200" {
    var log = try OpLog.init(testing.allocator, 0);
    defer log.deinit();
    try testing.expectEqual(@as(usize, DEFAULT_MAX_ENTRIES), log.max_entries);
}
