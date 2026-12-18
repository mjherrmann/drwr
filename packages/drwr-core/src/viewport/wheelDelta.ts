/**
 * Normalize WheelEvent deltas to screen pixels across deltaMode values.
 *
 * DOM_DELTA_PIXEL = 0, DOM_DELTA_LINE = 1, DOM_DELTA_PAGE = 2.
 *
 * Wheel routing (Requirement 2.5):
 * - Trackpad two-finger scroll (pixel with deltaX, or fine |deltaY| < 4) → pan
 * - Trackpad / touchscreen pinch (ctrl/meta wheel; multi-touch distance) → zoom
 * - Mouse wheel notches (line/page, or vertical-only |deltaY| ≥ 4) → zoom
 *
 * Once a stream is classified as mouse or trackpad, that channel sticks for the
 * whole burst; only a quiet gap of {@link WHEEL_CHANNEL_IDLE_MS} reopens
 * classification. Fast mouse scroll often varies |deltaY| (acceleration); those
 * bursts stay zoom via the mouse channel lock. Touch one-finger drag and
 * two-finger pan/pinch do not use this module.
 */

/** Approximate line height used when `deltaMode === DOM_DELTA_LINE`. */
export const WHEEL_LINE_HEIGHT_PX = 16;

/** Fallback page height when `deltaMode === DOM_DELTA_PAGE` and no container height is given. */
export const WHEEL_PAGE_HEIGHT_FALLBACK_PX = 800;

/**
 * Minimum |deltaY| in pixel mode treated as a large discrete mouse notch.
 * Chromium mice often report ~100px; smaller notches use {@link WHEEL_TRACKPAD_MAX_ABS_DELTA_Y}.
 */
export const WHEEL_PIXEL_NOTCH_MIN_PX = 40;

/**
 * Pixel |deltaY| below this is treated as trackpad pan (fine finger motion).
 * Vertical-only |deltaY| at or above this locks the mouse channel (zoom), including
 * fast accelerated mouse bursts whose |deltaY| varies above this floor.
 */
export const WHEEL_TRACKPAD_MAX_ABS_DELTA_Y = 4;

/** Treat |deltaX| below this as vertical-only (mouse notches are Y-only). */
export const WHEEL_AXIS_EPS_PX = 1;

/**
 * Near-zero |delta| treated as an empty wheel tick (no motion).
 * Long vertical-only empty streaks lock the mouse channel — some mice emit
 * deltaY ≈ 0 between notches; those must not flip the burst to trackpad.
 */
export const WHEEL_EMPTY_EPS_PX = 0.001;

/** Consecutive vertical-only empty ticks that lock the mouse channel. */
export const WHEEL_ZERO_DY_MOUSE_LOCK_COUNT = 4;

/**
 * Idle gap after which mouse/trackpad channel identity is cleared.
 * Short end of a practical 200–500ms range so switching devices feels snappy
 * while still covering a normal scroll burst.
 */
export const WHEEL_CHANNEL_IDLE_MS = 200;

/** @deprecated Use {@link WHEEL_CHANNEL_IDLE_MS}. */
export const WHEEL_TRACKPAD_STICKY_MS = WHEEL_CHANNEL_IDLE_MS;

export type WheelInputChannel = "unknown" | "mouse" | "trackpad";

export interface NormalizeWheelDeltaOptions {
  /** Container height for page-mode deltas; defaults to {@link WHEEL_PAGE_HEIGHT_FALLBACK_PX}. */
  readonly pageHeightPx?: number;
}

let channel: WheelInputChannel = "unknown";
let lastEventMs = 0;
let zeroDyStreak = 0;

/** Clears classifier history (tests / gesture reset). */
export function resetWheelEventClassifier(): void {
  channel = "unknown";
  lastEventMs = 0;
  zeroDyStreak = 0;
}

/**
 * Convert wheel `deltaX`/`deltaY` into screen pixels regardless of `deltaMode`.
 */
export function normalizeWheelDelta(
  event: Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode">,
  options: NormalizeWheelDeltaOptions = {},
): { dx: number; dy: number } {
  const scale = wheelDeltaScale(event.deltaMode, options.pageHeightPx);
  return {
    dx: event.deltaX * scale,
    dy: event.deltaY * scale,
  };
}

/**
 * Whether this wheel event should zoom (vs pan).
 *
 * - Ctrl/Cmd (trackpad pinch often sets `ctrlKey`) → zoom (does not lock channel)
 * - `deltaMode` line/page → zoom and lock mouse channel
 * - Pixel mode: if mouse/trackpad channel is already locked for this burst → stick
 * - Else: meaningful `deltaX` or fine |deltaY| in (0, 4) → pan/trackpad;
 *   vertical-only |deltaY| ≥ 4 → zoom/mouse; long vertical-only deltaY ≈ 0
 *   streaks → lock mouse (empty ticks between notches); then stick until idle
 */
export function wheelEventPrefersZoom(
  event: Pick<WheelEvent, "ctrlKey" | "metaKey" | "deltaMode" | "deltaX" | "deltaY">,
  nowMs: number = wheelNowMs(),
): boolean {
  if (event.ctrlKey || event.metaKey) return true;

  refreshChannelIdle(nowMs);

  if (event.deltaMode === 1 || event.deltaMode === 2) {
    lockChannel("mouse", nowMs);
    return true;
  }
  if (event.deltaMode === 0) {
    return prefersZoomPixelMode(event.deltaX, event.deltaY, nowMs);
  }
  return false;
}

function prefersZoomPixelMode(deltaX: number, deltaY: number, nowMs: number): boolean {
  const absX = Math.abs(deltaX);
  const absY = Math.abs(deltaY);

  if (channel === "trackpad") {
    touchChannel(nowMs);
    return false;
  }
  if (channel === "mouse") {
    touchChannel(nowMs);
    // Empty ticks still prefer zoom routing; ViewportController no-ops deltaY === 0.
    return true;
  }

  // Vertical-only empty ticks: do not lock trackpad. A long streak is mouse.
  if (absX < WHEEL_AXIS_EPS_PX && absY < WHEEL_EMPTY_EPS_PX) {
    zeroDyStreak += 1;
    touchChannel(nowMs);
    if (zeroDyStreak >= WHEEL_ZERO_DY_MOUSE_LOCK_COUNT) {
      lockChannel("mouse", nowMs);
    }
    return false;
  }
  zeroDyStreak = 0;

  if (absX >= WHEEL_AXIS_EPS_PX) {
    lockChannel("trackpad", nowMs);
    return false;
  }

  if (absY < WHEEL_TRACKPAD_MAX_ABS_DELTA_Y) {
    lockChannel("trackpad", nowMs);
    return false;
  }

  // Vertical-only |deltaY| ≥ 4 (including large notches and fast accelerated bursts).
  lockChannel("mouse", nowMs);
  return true;
}

function refreshChannelIdle(nowMs: number): void {
  if (lastEventMs > 0 && nowMs - lastEventMs > WHEEL_CHANNEL_IDLE_MS) {
    channel = "unknown";
    zeroDyStreak = 0;
  }
}

function lockChannel(next: Exclude<WheelInputChannel, "unknown">, nowMs: number): void {
  channel = next;
  lastEventMs = nowMs;
}

function touchChannel(nowMs: number): void {
  lastEventMs = nowMs;
}

function wheelDeltaScale(deltaMode: number, pageHeightPx: number | undefined): number {
  if (deltaMode === 1) return WHEEL_LINE_HEIGHT_PX;
  if (deltaMode === 2) return pageHeightPx ?? WHEEL_PAGE_HEIGHT_FALLBACK_PX;
  return 1;
}

function wheelNowMs(): number {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}
