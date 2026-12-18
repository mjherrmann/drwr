//! CRDT metadata structures for LWW-Register and OR-Set conflict resolution.
//! Internal-only — never exported in document JSON (Req 12.2).

const std = @import("std");
const Allocator = std.mem.Allocator;

/// Metadata for a single LWW register field.
pub const FieldMeta = struct {
    timestamp: u64,
    peer_id: []const u8, // arena-allocated
};

/// Membership state for a collection entry (OR-Set).
pub const CollectionEntry = struct {
    /// null = live entry; non-null = tombstoned with the deleting Op's metadata.
    tombstone: ?FieldMeta,
};

/// Full CRDT state for a document — allocated in the engine arena.
pub const CrdtState = struct {
    /// Document_Path → FieldMeta for LWW registers.
    /// Key example: "nodes/node-123/bounds/x"
    field_meta: std.StringHashMapUnmanaged(FieldMeta),
    /// "collection_path/id" → CollectionEntry for OR-Set membership.
    /// Key example: "nodes/node-123"
    collection_meta: std.StringHashMapUnmanaged(CollectionEntry),
    /// Local Lamport counter — increments by 1 for each locally-generated Op.
    clock: u64,
    /// Local peer id — arena-allocated. Defaults to "_init" until set externally.
    peer_id: []const u8,

    const Self = @This();

    pub fn init() Self {
        return .{
            .field_meta = .empty,
            .collection_meta = .empty,
            .clock = 0,
            .peer_id = "_init",
        };
    }

    /// Increment the local Lamport clock by 1 and return the new value.
    /// Called when generating a local Op (Req 11.1).
    pub fn incrementClock(self: *Self) u64 {
        self.clock += 1;
        return self.clock;
    }

    /// Advance the local clock on receipt of a remote Op (Req 11.2).
    /// Sets clock = max(local, remote_timestamp) + 1.
    pub fn advanceClock(self: *Self, remote_timestamp: u64) void {
        if (remote_timestamp > self.clock) {
            self.clock = remote_timestamp + 1;
        } else {
            self.clock += 1;
        }
    }

    /// Set the peer ID (arena-allocated string).
    pub fn setPeerId(self: *Self, peer_id: []const u8) void {
        self.peer_id = peer_id;
    }

    /// Release hash map backing storage. Keys/values are arena-allocated and freed
    /// when the arena (parsed document) is deinitialized — only the hash table
    /// internal arrays need explicit cleanup via gpa.
    pub fn deinit(self: *Self, gpa: Allocator) void {
        self.field_meta.deinit(gpa);
        self.collection_meta.deinit(gpa);
        self.* = init();
    }

    /// Initialize CRDT metadata from a freshly loaded document.
    /// All existing fields get ts=0, peer="_init". All existing collection entries
    /// (nodes, connectors, groups) are registered as live (no tombstone).
    pub fn initFromDocument(self: *Self, gpa: Allocator, arena: Allocator, doc: *const std.json.ObjectMap) !void {
        const init_peer = "_init";

        // Initialize collection entries + field metadata for nodes
        if (doc.get("nodes")) |nodes_val| {
            if (nodes_val == .object) {
                try self.initCollectionMeta(gpa, arena, "nodes", &nodes_val.object, init_peer);
            }
        }

        // Initialize collection entries + field metadata for connectors
        if (doc.get("connectors")) |connectors_val| {
            if (connectors_val == .object) {
                try self.initCollectionMeta(gpa, arena, "connectors", &connectors_val.object, init_peer);
            }
        }

        // Initialize collection entries + field metadata for groups
        if (doc.get("groups")) |groups_val| {
            if (groups_val == .object) {
                try self.initCollectionMeta(gpa, arena, "groups", &groups_val.object, init_peer);
            }
        }
    }

    /// Register all entries in a collection map as live (no tombstone) and walk
    /// their fields to populate field_meta with ts=0.
    fn initCollectionMeta(
        self: *Self,
        gpa: Allocator,
        arena: Allocator,
        collection_path: []const u8,
        collection_map: *const std.json.ObjectMap,
        init_peer: []const u8,
    ) !void {
        var it = collection_map.iterator();
        while (it.next()) |entry| {
            const id = entry.key_ptr.*;

            // Register collection entry as live
            const col_key = try std.fmt.allocPrint(arena, "{s}/{s}", .{ collection_path, id });
            try self.collection_meta.put(gpa, col_key, .{ .tombstone = null });

            // Walk fields in the entry value to populate field_meta
            if (entry.value_ptr.* == .object) {
                try self.initObjectFields(gpa, arena, col_key, &entry.value_ptr.object, init_peer, 0);
            }
        }
    }

    /// Recursively walk an object's fields and register each leaf with the given peer.
    /// Public so that ops.zig can initialize field_meta after an insert operation.
    pub fn initObjectFields(
        self: *Self,
        gpa: Allocator,
        arena: Allocator,
        parent_path: []const u8,
        obj: *const std.json.ObjectMap,
        init_peer: []const u8,
        init_timestamp: u64,
    ) !void {
        var it = obj.iterator();
        while (it.next()) |entry| {
            const key = entry.key_ptr.*;
            const field_path = try std.fmt.allocPrint(arena, "{s}/{s}", .{ parent_path, key });

            switch (entry.value_ptr.*) {
                .object => |inner| {
                    // Recurse into nested objects
                    try self.initObjectFields(gpa, arena, field_path, &inner, init_peer, init_timestamp);
                },
                .array => {
                    // Arrays are leaf values in field_meta (e.g. waypoints)
                    try self.field_meta.put(gpa, field_path, .{
                        .timestamp = init_timestamp,
                        .peer_id = init_peer,
                    });
                },
                else => {
                    // Scalar leaf
                    try self.field_meta.put(gpa, field_path, .{
                        .timestamp = init_timestamp,
                        .peer_id = init_peer,
                    });
                },
            }
        }
    }
};
