//! Diagram document helpers over `std.json.Value` trees.

const std = @import("std");
const Allocator = std.mem.Allocator;

pub const MIN_NODE_SCALE: f64 = 0.05;
pub const MAX_NODE_SCALE: f64 = 500.0;

pub const FALLBACK_LABEL_FONT_SIZE: f64 = 12;
pub const FALLBACK_LABEL_FONT_FAMILY = "sans-serif";
pub const FALLBACK_LABEL_FONT_WEIGHT: f64 = 400;
pub const FALLBACK_LABEL_COLOR = "#111827";

pub fn requireDocObject(value: *std.json.Value) !*std.json.ObjectMap {
    if (value.* != .object) return error.InvalidDocument;
    return &value.object;
}

// requireArrayPtr removed — document model is now map-based (ObjectMap).

pub fn requireStringField(obj: *const std.json.ObjectMap, key: []const u8) ![]const u8 {
    const value = obj.get(key) orelse return error.MissingField;
    if (value != .string) return error.InvalidField;
    return value.string;
}

pub fn asNumber(value: std.json.Value) !f64 {
    return switch (value) {
        .float => |f| f,
        .integer => |i| @floatFromInt(i),
        else => error.InvalidField,
    };
}

pub fn requireNumberField(obj: *const std.json.ObjectMap, key: []const u8) !f64 {
    const value = obj.get(key) orelse return error.MissingField;
    return asNumber(value);
}

pub fn normalizeAngle(deg: f64) f64 {
    const wrapped = @mod(deg, 360.0);
    const positive = if (wrapped < 0) wrapped + 360.0 else wrapped;
    if (positive >= 360.0 - 1e-9 or positive < 1e-9) return 0;
    return positive;
}

pub fn clampScale(value: f64) f64 {
    return @min(MAX_NODE_SCALE, @max(MIN_NODE_SCALE, value));
}

// findNodeIndex, findConnectorIndex, requireNodePtr, requireConnectorPtr removed —
// document model uses ObjectMap; lookups go through requireNodeByKey / requireConnectorByKey.

// ── Map-based helpers ────────────────────────────────────────────────────────

pub fn requireObjectMapPtr(obj: *std.json.ObjectMap, key: []const u8) !*std.json.ObjectMap {
    const value = obj.getPtr(key) orelse return error.InvalidDocument;
    if (value.* != .object) return error.InvalidDocument;
    return &value.object;
}

pub fn requireNodeByKey(nodes_map: *std.json.ObjectMap, id: []const u8) !*std.json.ObjectMap {
    const val = nodes_map.getPtr(id) orelse return error.NodeNotFound;
    if (val.* != .object) return error.InvalidDocument;
    return &val.object;
}

pub fn requireConnectorByKey(connectors_map: *std.json.ObjectMap, id: []const u8) !*std.json.ObjectMap {
    const val = connectors_map.getPtr(id) orelse return error.ConnectorNotFound;
    if (val.* != .object) return error.InvalidDocument;
    return &val.object;
}

pub fn nodeExistsInMap(nodes_map: *const std.json.ObjectMap, id: []const u8) bool {
    return nodes_map.contains(id);
}

pub fn connectorExistsInMap(connectors_map: *const std.json.ObjectMap, id: []const u8) bool {
    return connectors_map.contains(id);
}

/// Deep-clone a JSON value into `allocator` (typically the document arena).
pub fn cloneValue(allocator: Allocator, value: std.json.Value) Allocator.Error!std.json.Value {
    return switch (value) {
        .null => .null,
        .bool => |b| .{ .bool = b },
        .integer => |i| .{ .integer = i },
        .float => |f| .{ .float = f },
        .number_string => |s| .{ .number_string = try allocator.dupe(u8, s) },
        .string => |s| .{ .string = try allocator.dupe(u8, s) },
        .array => |arr| blk: {
            var out = try std.json.Array.initCapacity(allocator, arr.items.len);
            errdefer out.deinit();
            for (arr.items) |item| {
                try out.append(try cloneValue(allocator, item));
            }
            break :blk .{ .array = out };
        },
        .object => |obj| blk: {
            var out: std.json.ObjectMap = .empty;
            errdefer freeObject(allocator, &out);
            var it = obj.iterator();
            while (it.next()) |entry| {
                const key = try allocator.dupe(u8, entry.key_ptr.*);
                errdefer allocator.free(key);
                const cloned = try cloneValue(allocator, entry.value_ptr.*);
                errdefer freeValue(allocator, cloned);
                try out.put(allocator, key, cloned);
            }
            break :blk .{ .object = out };
        },
    };
}

pub fn freeValue(allocator: Allocator, value: std.json.Value) void {
    switch (value) {
        .null, .bool, .integer, .float => {},
        .number_string => |s| allocator.free(s),
        .string => |s| allocator.free(s),
        .array => |arr| {
            var mutable = arr;
            for (mutable.items) |item| freeValue(allocator, item);
            mutable.deinit();
        },
        .object => |obj| {
            var mutable = obj;
            freeObject(allocator, &mutable);
        },
    }
}

fn freeObject(allocator: Allocator, obj: *std.json.ObjectMap) void {
    var it = obj.iterator();
    while (it.next()) |entry| {
        allocator.free(entry.key_ptr.*);
        freeValue(allocator, entry.value_ptr.*);
    }
    obj.deinit(allocator);
}

pub fn setNumber(obj: *std.json.ObjectMap, allocator: Allocator, key: []const u8, number: f64) !void {
    const value: std.json.Value = numberValue(number);
    if (obj.getPtr(key)) |ptr| {
        freeValue(allocator, ptr.*);
        ptr.* = value;
        return;
    }
    const owned_key = try allocator.dupe(u8, key);
    errdefer allocator.free(owned_key);
    try obj.put(allocator, owned_key, value);
}

pub fn numberValue(number: f64) std.json.Value {
    if (number == @trunc(number) and
        number >= @as(f64, @floatFromInt(std.math.minInt(i64))) and
        number <= @as(f64, @floatFromInt(std.math.maxInt(i64))))
    {
        return .{ .integer = @intFromFloat(number) };
    }
    return .{ .float = number };
}

pub fn putCloned(
    obj: *std.json.ObjectMap,
    allocator: Allocator,
    key: []const u8,
    value: std.json.Value,
) !void {
    const cloned = try cloneValue(allocator, value);
    errdefer freeValue(allocator, cloned);
    if (obj.getPtr(key)) |ptr| {
        freeValue(allocator, ptr.*);
        ptr.* = cloned;
        return;
    }
    const owned_key = try allocator.dupe(u8, key);
    errdefer allocator.free(owned_key);
    try obj.put(allocator, owned_key, cloned);
}

pub fn removeField(obj: *std.json.ObjectMap, allocator: Allocator, key: []const u8) void {
    // Document mutations use an arena allocator; individual key/value frees are
    // unnecessary. Drop the entry so subsequent lookups miss the field.
    _ = allocator;
    _ = obj.orderedRemove(key);
}

pub fn normalizeNodeLabel(allocator: Allocator, doc: *std.json.ObjectMap, label: *std.json.ObjectMap) !void {
    const defaults_obj: ?*std.json.ObjectMap = blk: {
        const defaults = doc.getPtr("defaults") orelse break :blk null;
        if (defaults.* != .object) break :blk null;
        break :blk &defaults.object;
    };

    try ensureLabelString(allocator, label, "fontFamily", defaults_obj, "labelFontFamily", FALLBACK_LABEL_FONT_FAMILY);
    try ensureLabelNumber(allocator, label, "fontSize", defaults_obj, "labelFontSize", FALLBACK_LABEL_FONT_SIZE);
    try ensureLabelNumber(allocator, label, "fontWeight", defaults_obj, "labelFontWeight", FALLBACK_LABEL_FONT_WEIGHT);
    try ensureLabelString(allocator, label, "color", defaults_obj, "labelColor", FALLBACK_LABEL_COLOR);
}

fn ensureLabelString(
    allocator: Allocator,
    label: *std.json.ObjectMap,
    key: []const u8,
    defaults: ?*std.json.ObjectMap,
    defaults_key: []const u8,
    fallback: []const u8,
) !void {
    if (label.get(key) != null) return;
    if (defaults) |d| {
        if (d.get(defaults_key)) |v| {
            if (v == .string) {
                try putCloned(label, allocator, key, v);
                return;
            }
        }
    }
    try putCloned(label, allocator, key, .{ .string = fallback });
}

fn ensureLabelNumber(
    allocator: Allocator,
    label: *std.json.ObjectMap,
    key: []const u8,
    defaults: ?*std.json.ObjectMap,
    defaults_key: []const u8,
    fallback: f64,
) !void {
    if (label.get(key) != null) return;
    if (defaults) |d| {
        if (d.get(defaults_key)) |v| {
            switch (v) {
                .float, .integer => {
                    try putCloned(label, allocator, key, v);
                    return;
                },
                else => {},
            }
        }
    }
    try setNumber(label, allocator, key, fallback);
}

/// Prune group memberRefs that point at missing nodes/connectors/groups (min 1 member).
pub fn pruneOrphanGroups(allocator: Allocator, doc: *std.json.ObjectMap) !void {
    const groups_val = doc.getPtr("groups") orelse return;
    if (groups_val.* != .object) return;

    const nodes_map = requireObjectMapPtr(doc, "nodes") catch return;
    const connectors_map = requireObjectMapPtr(doc, "connectors") catch return;
    var groups = &groups_val.object;

    var guard: usize = 0;
    while (guard < 64) : (guard += 1) {
        var changed = false;
        var next: std.json.ObjectMap = .empty;
        errdefer {
            var it = next.iterator();
            while (it.next()) |entry| {
                allocator.free(entry.key_ptr.*);
                freeValue(allocator, entry.value_ptr.*);
            }
            next.deinit(allocator);
        }

        var group_ids: std.StringHashMapUnmanaged(void) = .empty;
        defer group_ids.deinit(allocator);
        var git = groups.iterator();
        while (git.next()) |entry| {
            if (entry.value_ptr.* != .object) continue;
            const id = entry.value_ptr.object.get("id") orelse continue;
            if (id == .string) try group_ids.put(allocator, id.string, {});
        }

        var it = groups.iterator();
        while (it.next()) |entry| {
            if (entry.value_ptr.* != .object) {
                changed = true;
                continue;
            }
            const g = entry.value_ptr.object;
            const refs_val = g.get("memberRefs") orelse {
                changed = true;
                continue;
            };
            if (refs_val != .array) {
                changed = true;
                continue;
            }

            var kept = std.json.Array.init(allocator);
            errdefer {
                for (kept.items) |item| freeValue(allocator, item);
                kept.deinit();
            }

            for (refs_val.array.items) |ref| {
                if (ref != .object) {
                    changed = true;
                    continue;
                }
                const kind = ref.object.get("kind") orelse {
                    changed = true;
                    continue;
                };
                const id = ref.object.get("id") orelse {
                    changed = true;
                    continue;
                };
                if (kind != .string or id != .string) {
                    changed = true;
                    continue;
                }
                const keep = if (std.mem.eql(u8, kind.string, "node"))
                    nodeExistsInMap(nodes_map, id.string)
                else if (std.mem.eql(u8, kind.string, "connector"))
                    connectorExistsInMap(connectors_map, id.string)
                else if (std.mem.eql(u8, kind.string, "group"))
                    group_ids.contains(id.string)
                else
                    false;
                if (keep) {
                    try kept.append(try cloneValue(allocator, ref));
                } else {
                    changed = true;
                }
            }

            if (kept.items.len < 1) {
                changed = true;
                for (kept.items) |item| freeValue(allocator, item);
                kept.deinit();
                continue;
            }

            if (kept.items.len != refs_val.array.items.len) changed = true;

            var group_clone = try cloneValue(allocator, entry.value_ptr.*);
            errdefer freeValue(allocator, group_clone);
            if (group_clone.object.getPtr("memberRefs")) |ptr| {
                freeValue(allocator, ptr.*);
                ptr.* = .{ .array = kept };
            } else {
                const key = try allocator.dupe(u8, "memberRefs");
                try group_clone.object.put(allocator, key, .{ .array = kept });
            }
            const group_id = entry.key_ptr.*;
            const next_key = try allocator.dupe(u8, group_id);
            errdefer allocator.free(next_key);
            try next.put(allocator, next_key, group_clone);
        }

        if (next.count() != groups.count()) changed = true;

        // Replace groups contents
        var old_it = groups.iterator();
        while (old_it.next()) |entry| {
            allocator.free(entry.key_ptr.*);
            freeValue(allocator, entry.value_ptr.*);
        }
        groups.deinit(allocator);
        groups.* = next;
        // Transfer ownership — don't free next
        next = .empty;

        if (groups.count() == 0) {
            removeField(doc, allocator, "groups");
            return;
        }
        if (!changed) return;
    }
}
