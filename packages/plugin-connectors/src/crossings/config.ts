/** Minimum jump/gap radius in world units. */
export const CROSSING_RADIUS_MIN = 6;

/** Multiplier of stroke width for jump/gap radius. */
export const CROSSING_RADIUS_STROKE_FACTOR = 3;

/** Jump/gap radius from stroke width: `max(6, strokeWidth * 3)`. */
export function jumpRadius(strokeWidth: number): number {
  return Math.max(CROSSING_RADIUS_MIN, strokeWidth * CROSSING_RADIUS_STROKE_FACTOR);
}
