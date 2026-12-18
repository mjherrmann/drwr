/** Count decimal places in a step so wheel adjustments stay on the step grid. */
function stepDecimals(step: number): number {
  if (!Number.isFinite(step) || step <= 0) return 0;
  const text = String(step);
  const dot = text.indexOf(".");
  return dot === -1 ? 0 : text.length - dot - 1;
}

/**
 * Next range value after a mouse-wheel tick.
 * Scroll up (negative deltaY) increases; scroll down decreases.
 * Returns `current` when deltaY is 0 or step is invalid.
 */
export function nextRangeValueFromWheel(
  current: number,
  deltaY: number,
  min: number,
  max: number,
  step: number,
): number {
  if (deltaY === 0 || !Number.isFinite(step) || step <= 0) return current;
  const direction = deltaY < 0 ? 1 : -1;
  const stepsFromMin = Math.round((current - min) / step);
  const raw = min + (stepsFromMin + direction) * step;
  const rounded = Number(raw.toFixed(stepDecimals(step)));
  return Math.min(max, Math.max(min, rounded));
}
