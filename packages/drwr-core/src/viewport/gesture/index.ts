/**
 * Gesture_Session module.
 *
 * Coalesces a pointer drag into a single Execution_Command committed at the end
 * of the gesture (or discarded on cancel).
 */

export { GestureSession } from "./GestureSession";
export type { GestureKind, IGestureSession } from "./GestureSession";
