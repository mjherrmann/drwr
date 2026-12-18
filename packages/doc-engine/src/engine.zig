//! Doc_Engine instance: load / apply / export with last-error reporting.

const std = @import("std");
const crdt = @import("crdt.zig");
const document = @import("document.zig");
const ops = @import("ops.zig");
const oplog = @import("oplog.zig");

const Allocator = std.mem.Allocator;
pub const CrdtState = crdt.CrdtState;
pub const OpLog = oplog.OpLog;

pub const Engine = struct {
    gpa: Allocator,
    parsed: ?std.json.Parsed(std.json.Value) = null,
    export_buf: ?[]u8 = null,
    error_buf: []u8 = &.{},
    crdt_state: CrdtState = CrdtState.init(),
    op_log: ?OpLog = null,
    /// Temporary owned strings for contextual Op apply errors (freed after serialize).
    op_error_bufs: std.ArrayListUnmanaged([]u8) = .empty,

    pub fn init(gpa: Allocator) Engine {
        return .{ .gpa = gpa };
    }

    pub fn deinit(self: *Engine) void {
        if (self.op_log) |*log| log.deinit();
        self.op_log = null;
        self.clearDocument();
        self.clearExport();
        self.clearError();
        self.deinitOpErrorBufs();
    }

    fn clearOpErrorBufs(self: *Engine) void {
        for (self.op_error_bufs.items) |msg| {
            self.gpa.free(msg);
        }
        self.op_error_bufs.clearRetainingCapacity();
    }

    fn deinitOpErrorBufs(self: *Engine) void {
        self.clearOpErrorBufs();
        self.op_error_bufs.deinit(self.gpa);
    }

    pub fn clearDocument(self: *Engine) void {
        // Deinit CRDT hash map backing arrays (keys live in arena, freed by parsed.deinit).
        self.crdt_state.deinit(self.gpa);
        if (self.parsed) |*parsed| {
            parsed.deinit();
            self.parsed = null;
        }
    }

    fn clearExport(self: *Engine) void {
        if (self.export_buf) |buf| {
            self.gpa.free(buf);
            self.export_buf = null;
        }
    }

    fn clearError(self: *Engine) void {
        if (self.error_buf.len != 0) {
            self.gpa.free(self.error_buf);
            self.error_buf = &.{};
        }
    }

    fn setError(self: *Engine, message: []const u8) void {
        self.clearError();
        self.error_buf = self.gpa.dupe(u8, message) catch {
            self.error_buf = &.{};
            return;
        };
    }

    pub fn lastErrorPtr(self: *const Engine) [*]const u8 {
        if (self.error_buf.len == 0) return @ptrCast(&empty_error);
        return self.error_buf.ptr;
    }

    pub fn lastErrorLen(self: *const Engine) usize {
        return self.error_buf.len;
    }

    pub fn loadJson(self: *Engine, bytes: []const u8) i32 {
        var parsed = std.json.parseFromSlice(std.json.Value, self.gpa, bytes, .{}) catch {
            self.setError("doc_load_json: invalid JSON");
            return -1;
        };
        if (parsed.value != .object) {
            parsed.deinit();
            self.setError("doc_load_json: document root must be an object");
            return -1;
        }

        const doc = &parsed.value.object;
        const arena = parsed.arena.allocator();

        // Detect format: nodes/connectors can be Array (legacy) or Object (map-based).
        const nodes_val = doc.get("nodes");
        const connectors_val = doc.get("connectors");
        if (nodes_val == null or connectors_val == null) {
            parsed.deinit();
            self.setError("doc_load_json: document requires 'nodes' and 'connectors' fields");
            return -1;
        }

        var migrated = false;

        // Migrate nodes: Array → ObjectMap
        if (nodes_val.? == .array) {
            const nodes_map = migrateArrayToMap(arena, nodes_val.?.array.items, "nodes") catch |err| {
                const msg = migrationErrorMessage(err);
                self.setError(msg);
                parsed.deinit();
                return -1;
            };
            if (doc.getPtr("nodes")) |ptr| {
                ptr.* = .{ .object = nodes_map };
            }
            migrated = true;
        } else if (nodes_val.? != .object) {
            parsed.deinit();
            self.setError("doc_load_json: 'nodes' must be an array or object");
            return -1;
        }

        // Migrate connectors: Array → ObjectMap
        if (connectors_val.? == .array) {
            const connectors_map = migrateArrayToMap(arena, connectors_val.?.array.items, "connectors") catch |err| {
                const msg = migrationErrorMessage(err);
                self.setError(msg);
                parsed.deinit();
                return -1;
            };
            if (doc.getPtr("connectors")) |ptr| {
                ptr.* = .{ .object = connectors_map };
            }
            migrated = true;
        } else if (connectors_val.? != .object) {
            parsed.deinit();
            self.setError("doc_load_json: 'connectors' must be an array or object");
            return -1;
        }

        // Migrate groups if present as array
        if (doc.get("groups")) |groups_val| {
            if (groups_val == .array) {
                const groups_map = migrateArrayToMap(arena, groups_val.array.items, "groups") catch |err| {
                    const msg = migrationErrorMessage(err);
                    self.setError(msg);
                    parsed.deinit();
                    return -1;
                };
                if (doc.getPtr("groups")) |ptr| {
                    ptr.* = .{ .object = groups_map };
                }
                migrated = true;
            }
        }

        // Bump version +1 on migration
        if (migrated) {
            bumpVersion(arena, doc) catch {
                parsed.deinit();
                self.setError("doc_load_json: failed to bump version during migration");
                return -1;
            };
        }

        self.clearDocument();
        self.clearError();
        self.parsed = parsed;

        // Initialize CRDT metadata from the loaded document (Req 12.3).
        // All existing fields get ts=0, peer="_init".
        const arena_alloc = self.parsed.?.arena.allocator();
        const doc_obj = &self.parsed.?.value.object;
        self.crdt_state.initFromDocument(self.gpa, arena_alloc, doc_obj) catch {
            self.clearDocument();
            self.setError("doc_load_json: failed to initialize CRDT metadata");
            return -1;
        };

        // Restore Lamport clock from persisted metadata (Req 11.4).
        // Initialize local counter to at least (persisted_timestamp + 1).
        if (doc_obj.get("_crdt_clock")) |clock_val| {
            const persisted_ts: u64 = switch (clock_val) {
                .integer => |i| if (i >= 0) @intCast(i) else 0,
                .float => |f| if (f >= 0) @intFromFloat(f) else 0,
                else => 0,
            };
            if (persisted_ts + 1 > self.crdt_state.clock) {
                self.crdt_state.clock = persisted_ts + 1;
            }
        }

        // Initialize Op_Log for undo/redo (Req 7.1).
        if (self.op_log) |*log| log.deinit();
        self.op_log = OpLog.init(self.gpa, oplog.DEFAULT_MAX_ENTRIES) catch {
            self.clearDocument();
            self.setError("doc_load_json: failed to initialize Op_Log");
            return -1;
        };

        return 0;
    }

    /// Apply a batch of CmRDT Ops (JSON). Each Op is applied independently — valid
    /// Ops succeed while invalid Ops are recorded in the error buffer. Returns 0 if all
    /// Ops applied successfully, or a negative integer (count of failures) if any failed.
    /// On partial failure, the error buffer contains a JSON array of {index, message}.
    /// Validates: Requirements 2.7, 13.1, 13.2, 13.3.
    pub fn applyOpsJson(self: *Engine, bytes: []const u8) i32 {
        const parsed_ptr = if (self.parsed) |*p| p else {
            self.setError("doc_apply_ops_json: no document loaded");
            return -1;
        };

        // Parse JSON input.
        var input_parsed = std.json.parseFromSlice(std.json.Value, self.gpa, bytes, .{}) catch {
            self.setError("doc_apply_ops_json: invalid JSON");
            return -1;
        };
        defer input_parsed.deinit();

        // Extract the ops array — accept both {"ops": [...]} wrapper and bare [...].
        const ops_array: []const std.json.Value = blk: {
            switch (input_parsed.value) {
                .array => |arr| break :blk arr.items,
                .object => |obj| {
                    if (obj.get("ops")) |ops_val| {
                        if (ops_val == .array) break :blk ops_val.array.items;
                    }
                    self.setError("doc_apply_ops_json: expected 'ops' array field or bare array");
                    return -1;
                },
                else => {
                    self.setError("doc_apply_ops_json: expected JSON array or object with 'ops' field");
                    return -1;
                },
            }
        };

        if (ops_array.len == 0) {
            self.clearError();
            return 0;
        }

        const doc = &parsed_ptr.value.object;
        const arena = parsed_ptr.arena.allocator();

        // Track errors: collect {index, message} pairs.
        self.clearOpErrorBufs();
        var errors: std.ArrayList(OpApplyError) = .empty;
        defer errors.deinit(self.gpa);

        for (ops_array, 0..) |op_val, idx| {
            const err_msg = self.applySingleOp(arena, doc, op_val);
            if (err_msg) |msg| {
                errors.append(self.gpa, .{ .index = idx, .message = msg }) catch {
                    self.setError("doc_apply_ops_json: out of memory recording errors");
                    return -1;
                };
            }
        }

        if (errors.items.len == 0) {
            self.clearError();
            return 0;
        }

        // Serialize errors to JSON array in error buffer.
        self.serializeOpErrors(errors.items);
        return -@as(i32, @intCast(errors.items.len));
    }

    const OpApplyError = struct {
        index: usize,
        message: []const u8,
    };

    /// Apply a single Op object. Returns null on success, or an error message on failure.
    fn applySingleOp(self: *Engine, arena: std.mem.Allocator, doc: *std.json.ObjectMap, op_val: std.json.Value) ?[]const u8 {
        if (op_val != .object) return "op entry is not an object";
        const obj = op_val.object;

        // Extract common fields.
        const kind_str = if (obj.get("op")) |v| (if (v == .string) v.string else null) else null;
        if (kind_str == null) return "missing or invalid 'op' field";

        const path_str = if (obj.get("path")) |v| (if (v == .string) v.string else null) else null;
        if (path_str == null) return "missing or invalid 'path' field";

        const ts_val = obj.get("ts") orelse return "missing 'ts' field";
        const timestamp: u64 = switch (ts_val) {
            .integer => |i| if (i >= 0) @intCast(i) else return "invalid 'ts' value: negative",
            .float => |f| if (f >= 0) @intFromFloat(f) else return "invalid 'ts' value: negative",
            else => return "invalid 'ts' field type",
        };

        const peer_str = if (obj.get("peer")) |v| (if (v == .string) v.string else null) else null;
        if (peer_str == null) return "missing or invalid 'peer' field";

        const id_str = if (obj.get("id")) |v| (if (v == .string) v.string else null) else null;

        if (std.mem.eql(u8, kind_str.?, "set")) {
            const value = obj.get("value") orelse return "set op missing 'value' field";
            _ = ops.applySet(
                &self.crdt_state,
                self.gpa,
                arena,
                doc,
                path_str.?,
                value,
                timestamp,
                peer_str.?,
            ) catch |err| {
                // Sets have no `id` field — derive entry id from /nodes/<id>/...
                return self.formatOpError(err, kind_str.?, path_str.?, entryIdFromPath(path_str.?));
            };
            return null;
        } else if (std.mem.eql(u8, kind_str.?, "insert")) {
            if (id_str == null) return "insert op missing or invalid 'id' field";
            const value = obj.get("value") orelse return "insert op missing 'value' field";
            _ = ops.applyInsert(
                &self.crdt_state,
                self.gpa,
                arena,
                doc,
                path_str.?,
                id_str.?,
                value,
                timestamp,
                peer_str.?,
            ) catch |err| {
                return self.formatOpError(err, kind_str.?, path_str.?, id_str);
            };
            return null;
        } else if (std.mem.eql(u8, kind_str.?, "delete")) {
            if (id_str == null) return "delete op missing or invalid 'id' field";
            _ = ops.applyDelete(
                &self.crdt_state,
                self.gpa,
                arena,
                doc,
                path_str.?,
                id_str.?,
                timestamp,
                peer_str.?,
            ) catch |err| {
                return self.formatOpError(err, kind_str.?, path_str.?, id_str);
            };
            return null;
        } else {
            return "unknown op kind";
        }
    }

    /// Build a contextual error string. Stored on the engine until serializeOpErrors.
    fn formatOpError(
        self: *Engine,
        err: @import("ops.zig").OpError,
        kind: []const u8,
        path: []const u8,
        id: ?[]const u8,
    ) []const u8 {
        const base = opErrorMessage(err);
        const msg = if (id) |entry_id|
            std.fmt.allocPrint(
                self.gpa,
                "{s} (op={s} path={s} id={s})",
                .{ base, kind, path, entry_id },
            ) catch return base
        else
            std.fmt.allocPrint(
                self.gpa,
                "{s} (op={s} path={s})",
                .{ base, kind, path },
            ) catch return base;
        self.op_error_bufs.append(self.gpa, msg) catch {
            self.gpa.free(msg);
            return base;
        };
        return msg;
    }

    /// Serialize error list as JSON array into the error buffer.
    fn serializeOpErrors(self: *Engine, errors: []const OpApplyError) void {
        // Build JSON manually for minimal allocations.
        var buf: std.ArrayList(u8) = .empty;

        buf.append(self.gpa, '[') catch {
            buf.deinit(self.gpa);
            return;
        };
        for (errors, 0..) |err_entry, i| {
            if (i > 0) buf.append(self.gpa, ',') catch {
                buf.deinit(self.gpa);
                return;
            };
            buf.appendSlice(self.gpa, "{\"index\":") catch {
                buf.deinit(self.gpa);
                return;
            };
            // Write index as decimal.
            var idx_buf: [20]u8 = undefined;
            const idx_str = std.fmt.bufPrint(&idx_buf, "{d}", .{err_entry.index}) catch {
                buf.deinit(self.gpa);
                return;
            };
            buf.appendSlice(self.gpa, idx_str) catch {
                buf.deinit(self.gpa);
                return;
            };
            buf.appendSlice(self.gpa, ",\"message\":\"") catch {
                buf.deinit(self.gpa);
                return;
            };
            // Escape message for JSON.
            for (err_entry.message) |c| {
                const ok = switch (c) {
                    '"' => buf.appendSlice(self.gpa, "\\\""),
                    '\\' => buf.appendSlice(self.gpa, "\\\\"),
                    '\n' => buf.appendSlice(self.gpa, "\\n"),
                    '\r' => buf.appendSlice(self.gpa, "\\r"),
                    '\t' => buf.appendSlice(self.gpa, "\\t"),
                    else => buf.append(self.gpa, c),
                };
                ok catch {
                    buf.deinit(self.gpa);
                    return;
                };
            }
            buf.appendSlice(self.gpa, "\"}") catch {
                buf.deinit(self.gpa);
                return;
            };
        }
        buf.append(self.gpa, ']') catch {
            buf.deinit(self.gpa);
            return;
        };

        self.clearError();
        const owned = buf.toOwnedSlice(self.gpa) catch {
            buf.deinit(self.gpa);
            return;
        };
        self.error_buf = owned;
        // Messages were copied into error_buf JSON; free temporaries.
        self.clearOpErrorBufs();
    }

    /// Set the local peer ID for CRDT conflict resolution.
    pub fn setPeerId(self: *Engine, bytes: []const u8) i32 {
        if (bytes.len == 0) {
            self.setError("doc_set_peer_id: peer id must not be empty");
            return -1;
        }
        if (self.parsed) |*p| {
            const arena = p.arena.allocator();
            const duped = arena.dupe(u8, bytes) catch {
                self.setError("doc_set_peer_id: out of memory");
                return -1;
            };
            self.crdt_state.setPeerId(duped);
        } else {
            // No document loaded yet — store on a gpa allocation that persists.
            const duped = self.gpa.dupe(u8, bytes) catch {
                self.setError("doc_set_peer_id: out of memory");
                return -1;
            };
            // Free old gpa-allocated peer_id if it's not the static default.
            if (!std.mem.eql(u8, self.crdt_state.peer_id, "_init")) {
                // Only free if allocated by gpa (not arena). We can't tell, so
                // skip free — acceptable small leak in the no-doc edge case.
            }
            self.crdt_state.setPeerId(duped);
        }
        return 0;
    }

    /// Garbage-collect tombstones with timestamp ≤ cutoff.
    /// Removes matching entries from collection_meta and their associated field_meta entries.
    /// Returns 0 on success, -1 on error. Validates: Requirements 14.1, 14.2.
    pub fn gcTombstones(self: *Engine, cutoff_ts: u64) i32 {
        if (self.parsed == null) {
            self.setError("doc_gc_tombstones: no document loaded");
            return -1;
        }

        // Collect keys of tombstoned entries with ts <= cutoff.
        var keys_to_remove: std.ArrayList([]const u8) = .empty;
        defer keys_to_remove.deinit(self.gpa);

        var it = self.crdt_state.collection_meta.iterator();
        while (it.next()) |entry| {
            if (entry.value_ptr.tombstone) |tombstone| {
                if (tombstone.timestamp <= cutoff_ts) {
                    keys_to_remove.append(self.gpa, entry.key_ptr.*) catch {
                        self.setError("doc_gc_tombstones: out of memory");
                        return -1;
                    };
                }
            }
        }

        // Remove collected tombstones and their associated field_meta entries.
        for (keys_to_remove.items) |col_key| {
            _ = self.crdt_state.collection_meta.remove(col_key);

            // Remove field_meta entries whose key starts with "col_key/"
            var field_keys_to_remove: std.ArrayList([]const u8) = .empty;
            defer field_keys_to_remove.deinit(self.gpa);

            var field_it = self.crdt_state.field_meta.iterator();
            while (field_it.next()) |field_entry| {
                const field_key = field_entry.key_ptr.*;
                // Match prefix: key must start with col_key + "/"
                if (field_key.len > col_key.len and
                    field_key[col_key.len] == '/' and
                    std.mem.startsWith(u8, field_key, col_key))
                {
                    field_keys_to_remove.append(self.gpa, field_key) catch {
                        self.setError("doc_gc_tombstones: out of memory");
                        return -1;
                    };
                }
            }

            for (field_keys_to_remove.items) |fk| {
                _ = self.crdt_state.field_meta.remove(fk);
            }
        }

        self.clearError();
        return 0;
    }

    /// Get the current Lamport clock value.
    pub fn getClock(self: *const Engine) u64 {
        return self.crdt_state.clock;
    }

    /// Set/restore the Lamport clock (e.g. on reload). Req 11.4: init to at
    /// least (persisted + 1), so we set clock = ts (caller passes persisted+1
    /// or raw value — WASM export wrapper handles the +1 policy).
    pub fn setClock(self: *Engine, ts: u64) void {
        self.crdt_state.clock = ts;
    }

    /// Undo the most recent local Op. Generates and applies inverse Op with new timestamp.
    /// Returns 0 on success (inverse Op JSON available via doc_last_error_ptr/len for
    /// the TS layer to submit through Op_Buffer). Returns -1 if nothing to undo.
    /// Validates: Requirements 7.2, 7.3, 7.4.
    pub fn docUndo(self: *Engine) i32 {
        const parsed_ptr = if (self.parsed) |*p| p else {
            self.setError("doc_undo: no document loaded");
            return -1;
        };
        var log = if (self.op_log) |*l| l else {
            self.setError("doc_undo: op_log not initialized");
            return -1;
        };

        const doc = &parsed_ptr.value.object;
        const arena = parsed_ptr.arena.allocator();

        const json = log.undo(&self.crdt_state, self.gpa, arena, doc) orelse {
            self.setError("doc_undo: nothing to undo");
            return -1;
        };

        // Store inverse Op JSON in export_buf so caller can read it via
        // doc_export_ptr/len pattern. Actually, use error_buf for the op JSON
        // since export_buf is for doc export. We'll use a dedicated approach:
        // store in error_buf (repurposed for undo/redo result output).
        self.clearError();
        self.error_buf = self.gpa.dupe(u8, json) catch {
            self.setError("doc_undo: out of memory");
            return -1;
        };
        return 0;
    }

    /// Redo the most recently undone Op. Re-applies original Op with new timestamp.
    /// Returns 0 on success (Op JSON available via doc_last_error_ptr/len).
    /// Returns -1 if nothing to redo.
    /// Validates: Requirement 7.5.
    pub fn docRedo(self: *Engine) i32 {
        const parsed_ptr = if (self.parsed) |*p| p else {
            self.setError("doc_redo: no document loaded");
            return -1;
        };
        var log = if (self.op_log) |*l| l else {
            self.setError("doc_redo: op_log not initialized");
            return -1;
        };

        const doc = &parsed_ptr.value.object;
        const arena = parsed_ptr.arena.allocator();

        const json = log.redo(&self.crdt_state, self.gpa, arena, doc) orelse {
            self.setError("doc_redo: nothing to redo");
            return -1;
        };

        self.clearError();
        self.error_buf = self.gpa.dupe(u8, json) catch {
            self.setError("doc_redo: out of memory");
            return -1;
        };
        return 0;
    }

    /// Push a local Op entry to the Op_Log for future undo/redo.
    /// Called by the local op application path.
    pub fn logLocalOp(self: *Engine, entry: oplog.OpLogEntry) void {
        if (self.op_log) |*log| {
            log.push(entry);
        }
    }

    pub fn exportJson(self: *Engine) i32 {
        const parsed_ptr = if (self.parsed) |*p| p else {
            self.setError("doc_export_json: no document loaded");
            return -1;
        };

        // Persist Lamport clock in document metadata (Req 11.3).
        // Stored as "_crdt_clock" top-level field — lightweight; not full CRDT meta.
        const doc = &parsed_ptr.value.object;
        const arena = parsed_ptr.arena.allocator();
        if (doc.getPtr("_crdt_clock")) |ptr| {
            ptr.* = .{ .integer = @intCast(self.crdt_state.clock) };
        } else {
            const key = arena.dupe(u8, "_crdt_clock") catch {
                self.setError("doc_export_json: out of memory persisting clock");
                return -1;
            };
            doc.put(arena, key, .{ .integer = @intCast(self.crdt_state.clock) }) catch {
                self.setError("doc_export_json: out of memory persisting clock");
                return -1;
            };
        }

        // Export directly — nodes, connectors, and groups are already stored as
        // ObjectMap (keyed by ID). All other top-level fields pass through unchanged.
        const bytes = self.stringifyValue(parsed_ptr.value) catch {
            self.setError("doc_export_json: stringify failed");
            return -1;
        };

        self.clearExport();
        self.clearError();
        self.export_buf = bytes;
        // Return length; callers read bytes via exportSlice / WASM doc_export_len.
        return @intCast(bytes.len);
    }

    pub fn exportLen(self: *const Engine) usize {
        if (self.export_buf) |buf| return buf.len;
        return 0;
    }

    pub fn exportSlice(self: *const Engine) []const u8 {
        return self.export_buf orelse &.{};
    }

    fn stringifyValue(self: *Engine, value: std.json.Value) Allocator.Error![]u8 {
        return std.json.Stringify.valueAlloc(self.gpa, value, .{});
    }
};

const MigrationError = error{
    DuplicateNodeId,
    DuplicateConnectorId,
    DuplicateGroupId,
    MissingId,
    InvalidEntry,
    OutOfMemory,
};

/// Convert an array of objects (each with an "id" field) into an ObjectMap keyed by ID.
fn migrateArrayToMap(
    arena: Allocator,
    items: []const std.json.Value,
    collection_name: []const u8,
) MigrationError!std.json.ObjectMap {
    var map: std.json.ObjectMap = .empty;
    errdefer {
        var it = map.iterator();
        while (it.next()) |entry| {
            arena.free(entry.key_ptr.*);
        }
        map.deinit(arena);
    }

    for (items) |item| {
        if (item != .object) return error.InvalidEntry;
        const id_val = item.object.get("id") orelse return error.MissingId;
        if (id_val != .string) return error.MissingId;
        const id = id_val.string;

        if (map.contains(id)) {
            // Build descriptive error — store in thread-local buf via caller.
            if (std.mem.eql(u8, collection_name, "nodes")) {
                return error.DuplicateNodeId;
            } else if (std.mem.eql(u8, collection_name, "connectors")) {
                return error.DuplicateConnectorId;
            } else {
                return error.DuplicateGroupId;
            }
        }

        const key = arena.dupe(u8, id) catch return error.OutOfMemory;
        map.put(arena, key, item) catch return error.OutOfMemory;
    }
    return map;
}

/// Increment the document's "version" field by 1.
fn bumpVersion(arena: Allocator, doc: *std.json.ObjectMap) !void {
    if (doc.getPtr("version")) |ver_ptr| {
        const current: i64 = switch (ver_ptr.*) {
            .integer => |i| i,
            .float => |f| @intFromFloat(f),
            else => 0,
        };
        ver_ptr.* = .{ .integer = current + 1 };
    } else {
        const key = try arena.dupe(u8, "version");
        try doc.put(arena, key, .{ .integer = 1 });
    }
}

/// Duplicate ID error message for user-facing diagnostics.
var dup_id_buf: [256]u8 = undefined;
var dup_id_len: usize = 0;

fn migrationErrorMessage(err: MigrationError) []const u8 {
    return switch (err) {
        error.DuplicateNodeId => "doc_load_json: duplicate node id found during migration",
        error.DuplicateConnectorId => "doc_load_json: duplicate connector id found during migration",
        error.DuplicateGroupId => "doc_load_json: duplicate group id found during migration",
        error.MissingId => "doc_load_json: entry missing 'id' field during migration",
        error.InvalidEntry => "doc_load_json: non-object entry found in collection during migration",
        error.OutOfMemory => "doc_load_json: out of memory during migration",
    };
}

const empty_error: [0]u8 = .{};

fn opErrorMessage(err: @import("ops.zig").OpError) []const u8 {
    return switch (err) {
        error.ParentTombstoned => "parent entry is tombstoned",
        error.ParentNotFound => "parent entry does not exist",
        error.PathSegmentNotFound => "path segment not found in document",
        error.PathSegmentNotObject => "path segment is not an object",
        error.InvalidPath => "invalid path",
        error.OutOfMemory => "out of memory",
    };
}

/// Extract collection entry id from a document path (`/nodes/<id>/...` → `<id>`).
fn entryIdFromPath(path: []const u8) ?[]const u8 {
    const effective = if (path.len > 0 and path[0] == '/') path[1..] else path;
    const first = std.mem.indexOfScalar(u8, effective, '/') orelse return null;
    const after = effective[first + 1 ..];
    if (after.len == 0) return null;
    const second = std.mem.indexOfScalar(u8, after, '/');
    return if (second) |pos| after[0..pos] else after;
}
