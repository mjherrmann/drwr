/**
 * Next option index after a mouse-wheel tick.
 * Scroll up (negative deltaY) moves forward; scroll down moves backward.
 * Clamped to `[0, length - 1]`. Returns `currentIndex` when deltaY is 0 or length ≤ 0.
 */
export function nextIndexFromWheel(
  currentIndex: number,
  deltaY: number,
  length: number,
): number {
  if (deltaY === 0 || length <= 0) return currentIndex;
  const direction = deltaY < 0 ? 1 : -1;
  return Math.min(length - 1, Math.max(0, currentIndex + direction));
}
