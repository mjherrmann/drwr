/**
 * Shared empty-click coordination between Select_Tool and Marquee_Select_Tool.
 *
 * `selectionBoundsGestureArmed` lets MoveNodeTool claim multi-select group-bounds
 * presses (including Alt+duplicate) so marquee/select do not treat the gap between
 * shapes as empty canvas — especially after Alt+duplicate offsets the new selection.
 */

let emptyClickPending = false;
let emptyClickAdditive = false;
let marqueeConsumed = false;
let selectionBoundsGestureArmed = false;

export function beginEmptyClick(additive: boolean): void {
  emptyClickPending = true;
  emptyClickAdditive = additive;
  marqueeConsumed = false;
}

export function markMarqueeConsumed(): void {
  marqueeConsumed = true;
}

export function armSelectionBoundsGesture(): void {
  selectionBoundsGestureArmed = true;
  emptyClickPending = false;
  marqueeConsumed = false;
}

export function isSelectionBoundsGestureArmed(): boolean {
  return selectionBoundsGestureArmed;
}

export function shouldClearSelectionOnEmptyClickUp(): boolean {
  return (
    emptyClickPending &&
    !marqueeConsumed &&
    !emptyClickAdditive &&
    !selectionBoundsGestureArmed
  );
}

export function resetEmptyClickState(): void {
  emptyClickPending = false;
  emptyClickAdditive = false;
  marqueeConsumed = false;
  selectionBoundsGestureArmed = false;
}
