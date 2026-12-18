import { describe, expect, it } from "vitest";

import {
  encodeOutlineEdgePortId,
  encodeParametricPortId,
  isOutlineEdgePortId,
  parseOutlineEdgePortId,
  parseParametricPortId,
} from "./parametricPortId";

describe("encodeParametricPortId", () => {
  it("encodes round-trip examples with canonical formatting", () => {
    expect(encodeParametricPortId("n", 0.25)).toBe("p:n:0.25");
    expect(encodeParametricPortId("e", 0.5)).toBe("p:e:0.5");
    expect(encodeParametricPortId("s", 0.125)).toBe("p:s:0.125");
    expect(encodeParametricPortId("w", 0)).toBe("p:w:0");
    expect(encodeParametricPortId("n", 1)).toBe("p:n:1");
  });

  it("trims trailing zeros and omits decimal when integral", () => {
    expect(encodeParametricPortId("n", 0.5)).toBe("p:n:0.5");
    expect(encodeParametricPortId("e", 0.250_000_4)).toBe("p:e:0.25");
    expect(encodeParametricPortId("s", 1.0)).toBe("p:s:1");
    expect(encodeParametricPortId("w", 0.0)).toBe("p:w:0");
  });

  it("clamps t to [0, 1] on encode", () => {
    expect(encodeParametricPortId("n", -0.5)).toBe("p:n:0");
    expect(encodeParametricPortId("e", 1.5)).toBe("p:e:1");
  });
});

describe("parseParametricPortId", () => {
  it("parses round-trip examples", () => {
    expect(parseParametricPortId("p:n:0.25")).toEqual({ edge: "n", t: 0.25 });
    expect(parseParametricPortId("p:e:0.5")).toEqual({ edge: "e", t: 0.5 });
    expect(parseParametricPortId("p:s:0.125")).toEqual({ edge: "s", t: 0.125 });
    expect(parseParametricPortId("p:w:0")).toEqual({ edge: "w", t: 0 });
    expect(parseParametricPortId("p:n:1")).toEqual({ edge: "n", t: 1 });
  });

  it("rejects malformed strings with id in the message", () => {
    for (const id of ["p:x:1", "p:n", "n:0.5", "p::0.5", "p:n:", "north", "p:n:abc"]) {
      expect(() => parseParametricPortId(id)).toThrow(new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
  });

  it("rejects t outside [0, 1] without clamping", () => {
    expect(() => parseParametricPortId("p:n:1.5")).toThrow(/p:n:1\.5/);
    expect(() => parseParametricPortId("p:e:-0.1")).toThrow(/p:e:-0\.1/);
  });
});

describe("outline edge port ids", () => {
  it("encodes and parses p:o{i}:{t}", () => {
    expect(encodeOutlineEdgePortId(0, 0.25)).toBe("p:o0:0.25");
    expect(encodeOutlineEdgePortId(2, 1)).toBe("p:o2:1");
    expect(parseOutlineEdgePortId("p:o0:0.25")).toEqual({ edgeIndex: 0, t: 0.25 });
    expect(isOutlineEdgePortId("p:o1:0.5")).toBe(true);
    expect(isOutlineEdgePortId("p:n:0.5")).toBe(false);
  });

  it("AABB parse rejects outline ids", () => {
    expect(() => parseParametricPortId("p:o0:0.5")).toThrow(/p:o0:0\.5/);
  });
});
