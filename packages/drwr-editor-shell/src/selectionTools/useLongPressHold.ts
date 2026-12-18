/**
 * Long-press hold for Lock/Unlock (~1s) with progress 0..1.
 * Commit fires once per successful hold; early release / Escape cancels.
 *
 * Uses native pointer listeners on the element ref so holds still work when a
 * parent stops React-delegated bubble events (diagram host isolation).
 */

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefCallback,
} from "react";

/** Hold duration before Lock/Unlock commits (ms). */
export const LOCK_HOLD_MS = 1000;

/** Tolerance for tests / acceptance window around LOCK_HOLD_MS. */
export const LOCK_HOLD_TOLERANCE_MS = 100;

/** Minimum hold (ms) that still counts as a successful commit in tests. */
export const LOCK_HOLD_COMMIT_MIN_MS = LOCK_HOLD_MS - LOCK_HOLD_TOLERANCE_MS;

const PROGRESS_TICK_MS = 32;

export type LongPressHoldApi = {
  readonly progress: number;
  readonly isHolding: boolean;
  /** Attach to the control element so native pointer listeners bind. */
  readonly ref: RefCallback<HTMLElement | null>;
  readonly keyBind: {
    onKeyDown: (e: ReactKeyboardEvent) => void;
    onKeyUp: (e: ReactKeyboardEvent) => void;
  };
};

type HoldSource = "pointer" | "key";

type BoundListeners = {
  readonly onPointerDown: (event: PointerEvent) => void;
  readonly onPointerEnd: (event: PointerEvent) => void;
};

/**
 * Pointer + keyboard long-press. Mid-hold selection change cancels via
 * `cancelToken` (pass a selection key that changes when selection changes).
 */
export function useLongPressHold(options: {
  readonly enabled: boolean;
  readonly holdMs?: number;
  readonly onCommit: () => void;
  /** When this value changes mid-hold, the hold cancels. */
  readonly cancelToken?: string;
}): LongPressHoldApi {
  const holdMs = options.holdMs ?? LOCK_HOLD_MS;
  const { enabled, onCommit, cancelToken } = options;

  const [progress, setProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);

  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const holdMsRef = useRef(holdMs);
  holdMsRef.current = holdMs;

  const holdSourceRef = useRef<HoldSource | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const startMsRef = useRef(0);
  const commitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const committedRef = useRef(false);
  const keyHeldRef = useRef(false);
  const elementRef = useRef<HTMLElement | null>(null);
  const listenersRef = useRef<BoundListeners | null>(null);

  const clearTimers = useCallback((): void => {
    if (commitTimerRef.current !== null) {
      clearTimeout(commitTimerRef.current);
      commitTimerRef.current = null;
    }
    if (progressTimerRef.current !== null) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }, []);

  const resetHold = useCallback((): void => {
    clearTimers();
    holdSourceRef.current = null;
    pointerIdRef.current = null;
    committedRef.current = false;
    keyHeldRef.current = false;
    startMsRef.current = 0;
    setProgress(0);
    setIsHolding(false);
  }, [clearTimers]);

  const finishCommit = useCallback((): void => {
    if (committedRef.current) return;
    committedRef.current = true;
    clearTimers();
    holdSourceRef.current = null;
    pointerIdRef.current = null;
    keyHeldRef.current = false;
    setProgress(1);
    onCommitRef.current();
    setProgress(0);
    setIsHolding(false);
  }, [clearTimers]);

  const beginHold = useCallback(
    (source: HoldSource): void => {
      if (!enabledRef.current) return;
      // Guard against double commit from pointer+key overlapping.
      if (holdSourceRef.current !== null) return;
      clearTimers();
      holdSourceRef.current = source;
      committedRef.current = false;
      startMsRef.current = performance.now();
      setProgress(0);
      setIsHolding(true);

      const ms = holdMsRef.current;
      progressTimerRef.current = setInterval(() => {
        const elapsed = performance.now() - startMsRef.current;
        setProgress(Math.min(1, elapsed / ms));
      }, PROGRESS_TICK_MS);

      commitTimerRef.current = setTimeout(() => {
        finishCommit();
      }, ms);
    },
    [clearTimers, finishCommit],
  );

  useEffect(() => {
    return () => {
      if (commitTimerRef.current !== null) clearTimeout(commitTimerRef.current);
      if (progressTimerRef.current !== null) clearInterval(progressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!enabled) resetHold();
  }, [enabled, resetHold]);

  const cancelTokenRef = useRef(cancelToken);
  useEffect(() => {
    if (cancelTokenRef.current !== cancelToken) {
      cancelTokenRef.current = cancelToken;
      if (holdSourceRef.current !== null) resetHold();
    }
  }, [cancelToken, resetHold]);

  const beginHoldRef = useRef(beginHold);
  beginHoldRef.current = beginHold;
  const resetHoldRef = useRef(resetHold);
  resetHoldRef.current = resetHold;

  const unbindElement = useCallback((el: HTMLElement, listeners: BoundListeners): void => {
    el.removeEventListener("pointerdown", listeners.onPointerDown);
    el.removeEventListener("pointerup", listeners.onPointerEnd);
    el.removeEventListener("pointercancel", listeners.onPointerEnd);
    el.removeEventListener("lostpointercapture", listeners.onPointerEnd);
  }, []);

  const ref = useCallback<RefCallback<HTMLElement | null>>(
    (el) => {
      const previous = elementRef.current;
      const previousListeners = listenersRef.current;
      if (previous !== null && previousListeners !== null) {
        unbindElement(previous, previousListeners);
      }
      elementRef.current = el;
      listenersRef.current = null;
      if (el === null) return;

      const onPointerDown = (event: PointerEvent): void => {
        if (!enabledRef.current) return;
        if ((event.button ?? 0) !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        try {
          el.setPointerCapture(event.pointerId);
        } catch {
          // ignore capture failures
        }
        pointerIdRef.current = event.pointerId;
        beginHoldRef.current("pointer");
      };

      const onPointerEnd = (event: PointerEvent): void => {
        if (pointerIdRef.current !== null && event.pointerId !== pointerIdRef.current) return;
        if (holdSourceRef.current === "pointer" && !committedRef.current) {
          resetHoldRef.current();
          return;
        }
        if (holdSourceRef.current === null) {
          pointerIdRef.current = null;
        }
      };

      const listeners: BoundListeners = { onPointerDown, onPointerEnd };
      listenersRef.current = listeners;
      el.addEventListener("pointerdown", onPointerDown);
      el.addEventListener("pointerup", onPointerEnd);
      el.addEventListener("pointercancel", onPointerEnd);
      el.addEventListener("lostpointercapture", onPointerEnd);
    },
    [unbindElement],
  );

  useEffect(() => {
    return () => {
      const el = elementRef.current;
      const listeners = listenersRef.current;
      if (el !== null && listeners !== null) {
        unbindElement(el, listeners);
      }
    };
  }, [unbindElement]);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent): void => {
      if (!enabled) return;
      if (e.key === "Escape") {
        if (holdSourceRef.current !== null) {
          e.preventDefault();
          e.stopPropagation();
          resetHold();
        }
        return;
      }
      if (e.key !== " " && e.key !== "Enter") return;
      if (e.repeat || keyHeldRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      keyHeldRef.current = true;
      beginHold("key");
    },
    [beginHold, enabled, resetHold],
  );

  const onKeyUp = useCallback(
    (e: ReactKeyboardEvent): void => {
      if (e.key !== " " && e.key !== "Enter") return;
      if (holdSourceRef.current === "key" && !committedRef.current) {
        e.preventDefault();
        resetHold();
        return;
      }
      keyHeldRef.current = false;
    },
    [resetHold],
  );

  return {
    progress,
    isHolding,
    ref,
    keyBind: {
      onKeyDown,
      onKeyUp,
    },
  };
}
