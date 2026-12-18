//! Path resolution utility for navigating the document tree.
//! Splits a Document_Path on `/`, walks ObjectMap keys segment by segment,
//! and returns the parent ObjectMap pointer + final key.
//!
//! Validates: Requirements 1.4 (O(1) map key lookup per segment), 2.4 (descriptive errors).

const std = @import("std");

/// Result of a successful path resolution.
pub const PathResult = struct {
    /// The parent ObjectMap containing the final key.
    parent: *std.json.ObjectMap,
    /// The final segment of the path (points into the original path slice).
    key: []const u8,
};

pub const PathError = error{
    /// Path is empty or contains only slashes.
    EmptyPath,
    /// An intermediate segment was not found in the parent ObjectMap.
    SegmentNotFound,
    /// An intermediate segment resolved to a non-object value (cannot descend further).
    SegmentNotObject,
};

/// Resolve a slash-delimited document path to the parent ObjectMap and final key.
///
/// Path format: `/nodes/node-123/bounds/x`
///   → splits on `/` → ["", "nodes", "node-123", "bounds", "x"]
///   → skips leading empty segment from leading `/`
///   → walks: doc["nodes"] → ObjectMap, then ["node-123"] → ObjectMap, then ["bounds"] → ObjectMap
///   → returns: parent = bounds ObjectMap, key = "x"
///
/// Single-segment path (e.g. `/nodes`) → parent = doc root, key = "nodes".
///
/// Errors:
///   - Empty path → PathError.EmptyPath
///   - Intermediate segment not found → PathError.SegmentNotFound
///   - Intermediate segment not an object → PathError.SegmentNotObject
pub fn resolvePath(doc: *std.json.ObjectMap, path: []const u8) PathError!PathResult {
    if (path.len == 0) return error.EmptyPath;

    // Skip leading '/' if present
    const effective = if (path[0] == '/') path[1..] else path;
    if (effective.len == 0) return error.EmptyPath;

    // Split into segments by iterating through '/' separators
    var current: *std.json.ObjectMap = doc;
    var remaining = effective;

    while (true) {
        // Find next '/' separator
        const sep_pos = std.mem.indexOfScalar(u8, remaining, '/');

        if (sep_pos == null) {
            // No more separators — this is the final segment (the key)
            if (remaining.len == 0) return error.EmptyPath;
            return .{
                .parent = current,
                .key = remaining,
            };
        }

        // Extract intermediate segment
        const segment = remaining[0..sep_pos.?];
        if (segment.len == 0) {
            // Double slash or trailing slash — skip empty segments
            remaining = remaining[sep_pos.? + 1 ..];
            continue;
        }

        // Walk into the intermediate segment
        const value_ptr = current.getPtr(segment) orelse return error.SegmentNotFound;
        if (value_ptr.* != .object) return error.SegmentNotObject;
        current = &value_ptr.object;

        remaining = remaining[sep_pos.? + 1 ..];
    }
}

// ── Unit Tests ──────────────────────────────────────────────────────────────

const testing = std.testing;

fn makeTestDoc(allocator: std.mem.Allocator) !std.json.Parsed(std.json.Value) {
    const json =
        \\{"nodes":{"n1":{"id":"n1","bounds":{"x":10,"y":20}}},"connectors":{"c1":{"id":"c1","type":"line"}},"meta":"top-level"}
    ;
    return std.json.parseFromSlice(std.json.Value, allocator, json, .{});
}

test "resolvePath: single segment resolves to doc root + key" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();
    const doc = &parsed.value.object;

    const result = try resolvePath(doc, "/nodes");
    try testing.expectEqual(doc, result.parent);
    try testing.expectEqualStrings("nodes", result.key);
}

test "resolvePath: multi-segment path resolves correctly" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();
    const doc = &parsed.value.object;

    const result = try resolvePath(doc, "/nodes/n1/bounds/x");
    // parent should be the "bounds" object
    try testing.expectEqualStrings("x", result.key);
    // Verify parent is the bounds object by checking it has "x" and "y"
    try testing.expect(result.parent.get("x") != null);
    try testing.expect(result.parent.get("y") != null);
}

test "resolvePath: two-segment path" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();
    const doc = &parsed.value.object;

    const result = try resolvePath(doc, "/nodes/n1");
    // parent = nodes ObjectMap, key = "n1"
    try testing.expectEqualStrings("n1", result.key);
    // parent should be the "nodes" collection map
    try testing.expect(result.parent.get("n1") != null);
}

test "resolvePath: path without leading slash" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();
    const doc = &parsed.value.object;

    const result = try resolvePath(doc, "nodes/n1/bounds/y");
    try testing.expectEqualStrings("y", result.key);
    try testing.expect(result.parent.get("x") != null);
}

test "resolvePath: empty path returns error" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();

    const err = resolvePath(&parsed.value.object, "");
    try testing.expectError(error.EmptyPath, err);
}

test "resolvePath: slash-only path returns error" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();

    const err = resolvePath(&parsed.value.object, "/");
    try testing.expectError(error.EmptyPath, err);
}

test "resolvePath: missing intermediate segment returns SegmentNotFound" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();

    const err = resolvePath(&parsed.value.object, "/nodes/nonexistent/bounds/x");
    try testing.expectError(error.SegmentNotFound, err);
}

test "resolvePath: intermediate segment is not object returns SegmentNotObject" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();

    // "meta" is a string, not an object — cannot descend into it
    const err = resolvePath(&parsed.value.object, "/meta/child");
    try testing.expectError(error.SegmentNotObject, err);
}

test "resolvePath: numeric leaf intermediate returns SegmentNotObject" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();

    // /nodes/n1/bounds/x is a number — trying to descend into it should fail
    const err = resolvePath(&parsed.value.object, "/nodes/n1/bounds/x/deeper");
    try testing.expectError(error.SegmentNotObject, err);
}

test "resolvePath: connector path resolves" {
    var parsed = try makeTestDoc(testing.allocator);
    defer parsed.deinit();
    const doc = &parsed.value.object;

    const result = try resolvePath(doc, "/connectors/c1/type");
    try testing.expectEqualStrings("type", result.key);
    // parent is the c1 connector object
    try testing.expect(result.parent.get("id") != null);
}
