/**
 * Parametric port id codecs:
 * - AABB: `p:{n|e|s|w}:{t}` with `t ∈ [0, 1]` along the box edge
 * - Outline: `p:o{edgeIndex}:{t}` with `t ∈ [0, 1]` equal-chord along outline edge
 *
 * Encode clamps `t` to `[0, 1]` and formats with up to 6 fractional digits.
 * Parse rejects malformed ids and `t` outside `[0, 1]` (no clamp on resolve).
 */

export type ParametricPortEdge = "n" | "e" | "s" | "w";

export interface ParsedParametricPortId {
  readonly edge: ParametricPortEdge;
  readonly t: number;
}

export interface ParsedOutlineEdgePortId {
  readonly edgeIndex: number;
  readonly t: number;
}

const EDGE_SET = new Set<string>(["n", "e", "s", "w"]);

/** Format `t` with ≤6 fractional digits; trim trailing zeros; omit decimal when integral. */
function formatParametricT(t: number): string {
  return t.toFixed(6).replace(/\.?0+$/, "");
}

function parseTFragment(id: string, tRaw: string): number {
  if (!/^\d+(\.\d+)?$/.test(tRaw)) {
    throw new Error(`parseParametricPortId failed: malformed parametric port id '${id}'`);
  }
  const t = Number(tRaw);
  if (!Number.isFinite(t) || t < 0 || t > 1) {
    throw new Error(
      `parseParametricPortId failed: t out of domain [0, 1] in parametric port id '${id}'`,
    );
  }
  return t;
}

/** Encode AABB edge + fraction as `p:{edge}:{t}`. Clamps `t` to `[0, 1]`. */
export function encodeParametricPortId(edge: ParametricPortEdge, t: number): string {
  const clamped = Math.min(1, Math.max(0, t));
  return `p:${edge}:${formatParametricT(clamped)}`;
}

/**
 * Encode outline edge index + equal-chord fraction as `p:o{edgeIndex}:{t}`.
 * Clamps `t` to `[0, 1]`; `edgeIndex` is floored to a non-negative integer.
 */
export function encodeOutlineEdgePortId(edgeIndex: number, t: number): string {
  const i = Number.isFinite(edgeIndex) ? Math.max(0, Math.floor(edgeIndex)) : 0;
  const clamped = Math.min(1, Math.max(0, t));
  return `p:o${i}:${formatParametricT(clamped)}`;
}

/**
 * Parse an AABB parametric port id. Throws when the string is malformed or `t`
 * is outside `[0, 1]` after parse (does not clamp). Outline ids (`p:o…`) throw.
 */
export function parseParametricPortId(id: string): ParsedParametricPortId {
  const match = /^p:([^:]+):(.+)$/.exec(id);
  if (match === null) {
    throw new Error(`parseParametricPortId failed: malformed parametric port id '${id}'`);
  }
  const edgeRaw = match[1]!;
  const tRaw = match[2]!;
  if (!EDGE_SET.has(edgeRaw)) {
    throw new Error(`parseParametricPortId failed: malformed parametric port id '${id}'`);
  }
  return { edge: edgeRaw as ParametricPortEdge, t: parseTFragment(id, tRaw) };
}

/**
 * Parse an outline-edge parametric port id (`p:o{edgeIndex}:{t}`).
 * Throws when malformed or `t` is outside `[0, 1]`.
 */
export function parseOutlineEdgePortId(id: string): ParsedOutlineEdgePortId {
  const match = /^p:o(\d+):(.+)$/.exec(id);
  if (match === null) {
    throw new Error(`parseOutlineEdgePortId failed: malformed outline port id '${id}'`);
  }
  const edgeIndex = Number(match[1]!);
  const t = parseTFragment(id, match[2]!);
  return { edgeIndex, t };
}

/** True when `id` uses the outline-edge grammar `p:o{i}:{t}`. */
export function isOutlineEdgePortId(id: string): boolean {
  return /^p:o\d+:/.test(id);
}
