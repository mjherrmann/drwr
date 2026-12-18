import { describe, expect, it } from "vitest";

import { decorateConnectorStroke } from "./decorate";
import { jumpRadius } from "./config";

describe("decorateConnectorStroke", () => {
  const horizontal = [
    { x: 0, y: 50 },
    { x: 200, y: 50 },
  ];
  const strokeWidth = 1;
  const r = jumpRadius(strokeWidth);

  it("returns null for mode none", () => {
    expect(
      decorateConnectorStroke(
        horizontal,
        [{ s: 100, role: "upper" }],
        "none",
        strokeWidth,
      ),
    ).toBeNull();
  });

  it("jump: upper gets arc opcode(s); lower role alone yields null", () => {
    const upper = decorateConnectorStroke(
      horizontal,
      [{ s: 100, role: "upper" }],
      "jump",
      strokeWidth,
    );
    expect(upper).not.toBeNull();
    expect(upper!.opcodes.some((op) => op.op === "arc")).toBe(true);

    const lowerOnly = decorateConnectorStroke(
      horizontal,
      [{ s: 100, role: "lower" }],
      "jump",
      strokeWidth,
    );
    expect(lowerOnly).toBeNull();
  });

  it("gap: lower splits into subpaths; upper role alone yields null", () => {
    const lower = decorateConnectorStroke(
      horizontal,
      [{ s: 100, role: "lower" }],
      "gap",
      strokeWidth,
    );
    expect(lower).not.toBeNull();
    const moves = lower!.opcodes.filter((op) => op.op === "move");
    expect(moves.length).toBeGreaterThanOrEqual(2);

    const upperOnly = decorateConnectorStroke(
      horizontal,
      [{ s: 100, role: "upper" }],
      "gap",
      strokeWidth,
    );
    expect(upperOnly).toBeNull();
  });

  it("gap: overlapping windows merge into one clearance", () => {
    const decorated = decorateConnectorStroke(
      horizontal,
      [
        { s: 100, role: "lower" },
        { s: 100 + r, role: "lower" },
      ],
      "gap",
      strokeWidth,
    );
    expect(decorated).not.toBeNull();
    const moves = decorated!.opcodes.filter((op) => op.op === "move");
    // Two close gaps should merge → still two subpaths (before + after), not three.
    expect(moves).toHaveLength(2);
  });

  it("jump: overlapping windows keep a single arc (skip closer-to-vertex)", () => {
    // Elbow path: vertex at s=100; crossings near mid of second leg favor farther site.
    const elbow = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 200 },
    ];
    const nearVertex = 100 + r + 1;
    const farther = 100 + 3 * r;
    const decorated = decorateConnectorStroke(
      elbow,
      [
        { s: nearVertex, role: "upper" },
        { s: farther, role: "upper" },
      ],
      "jump",
      strokeWidth,
    );
    expect(decorated).not.toBeNull();
    const arcs = decorated!.opcodes.filter((op) => op.op === "arc");
    expect(arcs).toHaveLength(1);
  });

  it("jump: non-overlapping windows keep both arcs", () => {
    const decorated = decorateConnectorStroke(
      horizontal,
      [
        { s: 40, role: "upper" },
        { s: 160, role: "upper" },
      ],
      "jump",
      strokeWidth,
    );
    expect(decorated).not.toBeNull();
    const arcs = decorated!.opcodes.filter((op) => op.op === "arc");
    expect(arcs).toHaveLength(2);
  });
});
