import { describe, expect, it } from "vitest";
import type { CrdtOp, WireChunk } from "./crdtOps";
import {
  isOpsNotify,
  parseOpsApplyResponse,
  parseOpsNotify,
  serializeOpsApply,
} from "./opsWireFormat";

const sampleOps: CrdtOp[] = [
  { op: "set", path: "/nodes/n1/bounds/x", value: 42, ts: 10, peer: "peer-a" },
  { op: "insert", path: "/nodes", id: "n2", value: { type: "rect" }, ts: 11, peer: "peer-a" },
];

function makeChunk(ops: CrdtOp[], id = "chunk-1-1700000000000"): WireChunk {
  return { ops, id };
}

describe("serializeOpsApply", () => {
  it("serializes a WireChunk as JSON-RPC 2.0 ops.apply request", () => {
    const chunk = makeChunk(sampleOps, "chunk-42-123");
    const json = serializeOpsApply(chunk);
    const parsed = JSON.parse(json);

    expect(parsed.jsonrpc).toBe("2.0");
    expect(parsed.id).toBe("chunk-42-123");
    expect(parsed.method).toBe("ops.apply");
    expect(parsed.params.ops).toEqual(sampleOps);
  });

  it("uses the chunk id as the JSON-RPC request id", () => {
    const chunk = makeChunk([], "my-chunk-id");
    const parsed = JSON.parse(serializeOpsApply(chunk));
    expect(parsed.id).toBe("my-chunk-id");
  });
});

describe("parseOpsApplyResponse", () => {
  it("parses a valid ack response", () => {
    const response = JSON.stringify({
      jsonrpc: "2.0",
      id: "chunk-1",
      result: { ok: true, ackClock: 55 },
    });

    const result = parseOpsApplyResponse(response);
    expect(result).toEqual({ ok: true, ackClock: 55 });
  });

  it("parses a response with ok: false", () => {
    const response = JSON.stringify({
      jsonrpc: "2.0",
      id: "chunk-1",
      result: { ok: false, ackClock: 10 },
    });

    const result = parseOpsApplyResponse(response);
    expect(result).toEqual({ ok: false, ackClock: 10 });
  });

  it("throws on invalid JSON", () => {
    expect(() => parseOpsApplyResponse("{not json")).toThrow("unparseable input");
  });

  it("throws on non-object response", () => {
    expect(() => parseOpsApplyResponse('"hello"')).toThrow("expected JSON object");
  });

  it("throws on missing jsonrpc field", () => {
    const json = JSON.stringify({ id: "x", result: { ok: true, ackClock: 1 } });
    expect(() => parseOpsApplyResponse(json)).toThrow("missing or invalid 'jsonrpc'");
  });

  it("throws on JSON-RPC error response", () => {
    const json = JSON.stringify({
      jsonrpc: "2.0",
      id: "chunk-1",
      error: { code: -32600, message: "Invalid Request" },
    });
    expect(() => parseOpsApplyResponse(json)).toThrow("server returned error (code -32600)");
  });

  it("throws on missing result field", () => {
    const json = JSON.stringify({ jsonrpc: "2.0", id: "chunk-1" });
    expect(() => parseOpsApplyResponse(json)).toThrow("missing 'result' field");
  });

  it("throws when result.ok is not boolean", () => {
    const json = JSON.stringify({
      jsonrpc: "2.0",
      id: "chunk-1",
      result: { ok: "yes", ackClock: 1 },
    });
    expect(() => parseOpsApplyResponse(json)).toThrow("'result.ok' must be a boolean");
  });

  it("throws when result.ackClock is not a number", () => {
    const json = JSON.stringify({
      jsonrpc: "2.0",
      id: "chunk-1",
      result: { ok: true, ackClock: "55" },
    });
    expect(() => parseOpsApplyResponse(json)).toThrow("'result.ackClock' must be a number");
  });
});

describe("parseOpsNotify", () => {
  it("parses a valid ops.notify notification", () => {
    const json = JSON.stringify({
      jsonrpc: "2.0",
      method: "ops.notify",
      params: { ops: sampleOps },
    });

    const result = parseOpsNotify(json);
    expect(result).toEqual(sampleOps);
  });

  it("throws on invalid JSON", () => {
    expect(() => parseOpsNotify("not-json")).toThrow("unparseable input");
  });

  it("throws on non-notify message", () => {
    const json = JSON.stringify({
      jsonrpc: "2.0",
      method: "ops.apply",
      params: { ops: [] },
    });
    expect(() => parseOpsNotify(json)).toThrow("not a valid ops.notify notification");
  });
});

describe("isOpsNotify", () => {
  it("returns true for valid ops.notify notification", () => {
    const msg = {
      jsonrpc: "2.0",
      method: "ops.notify",
      params: { ops: sampleOps },
    };
    expect(isOpsNotify(msg)).toBe(true);
  });

  it("returns true for empty ops array", () => {
    const msg = {
      jsonrpc: "2.0",
      method: "ops.notify",
      params: { ops: [] },
    };
    expect(isOpsNotify(msg)).toBe(true);
  });

  it("returns false for null", () => {
    expect(isOpsNotify(null)).toBe(false);
  });

  it("returns false for non-object", () => {
    expect(isOpsNotify("hello")).toBe(false);
  });

  it("returns false for wrong jsonrpc version", () => {
    const msg = { jsonrpc: "1.0", method: "ops.notify", params: { ops: [] } };
    expect(isOpsNotify(msg)).toBe(false);
  });

  it("returns false for wrong method", () => {
    const msg = { jsonrpc: "2.0", method: "ops.apply", params: { ops: [] } };
    expect(isOpsNotify(msg)).toBe(false);
  });

  it("returns false when id is present (not a notification)", () => {
    const msg = { jsonrpc: "2.0", id: "req-1", method: "ops.notify", params: { ops: [] } };
    expect(isOpsNotify(msg)).toBe(false);
  });

  it("returns false when params.ops is not an array", () => {
    const msg = { jsonrpc: "2.0", method: "ops.notify", params: { ops: "not-array" } };
    expect(isOpsNotify(msg)).toBe(false);
  });

  it("returns false when params is missing", () => {
    const msg = { jsonrpc: "2.0", method: "ops.notify" };
    expect(isOpsNotify(msg)).toBe(false);
  });
});
