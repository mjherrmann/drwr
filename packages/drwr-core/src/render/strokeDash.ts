/**
 * Resolve `strokeDasharray` style tokens (`solid` / `dashed` / `dotted`) or raw
 * dash patterns into SVG attribute / canvas `setLineDash` values.
 */

const DASH_TOKENS: Readonly<Record<string, readonly number[]>> = {
  solid: [],
  dashed: [6, 4],
  dotted: [1.5, 3.5],
};

function parseRawDashPattern(value: string): readonly number[] {
  const parts = value
    .trim()
    .split(/[\s,]+/)
    .filter((part) => part.length > 0)
    .map(Number);
  if (parts.length === 0 || parts.some((n) => !Number.isFinite(n) || n < 0)) {
    return [];
  }
  return parts;
}

/**
 * Canvas dash lengths for a style token or raw pattern.
 * Empty array means a solid stroke.
 */
export function strokeDashPattern(strokeDasharray: string): readonly number[] {
  const token = DASH_TOKENS[strokeDasharray];
  if (token !== undefined) return token;
  return parseRawDashPattern(strokeDasharray);
}

/**
 * Local-space dash lengths for a scaled node draw, matching SVG
 * `vector-effect="non-scaling-stroke"` so dash size stays stable in world space.
 * Uses average scale (same compromise as {@link localStrokeWidth}).
 */
export function localStrokeDashPattern(
  strokeDasharray: string,
  scaleX: number,
  scaleY: number,
): readonly number[] {
  const pattern = strokeDashPattern(strokeDasharray);
  if (pattern.length === 0) return pattern;
  const avgScale = (Math.abs(scaleX) + Math.abs(scaleY)) / 2;
  if (!(avgScale > 0) || avgScale === 1) return pattern;
  return pattern.map((length) => length / avgScale);
}

/**
 * SVG `stroke-dasharray` attribute value, or `null` for a solid stroke.
 */
export function strokeDashSvgAttr(strokeDasharray: string): string | null {
  const pattern = strokeDashPattern(strokeDasharray);
  if (pattern.length === 0) return null;
  return pattern.join(" ");
}
