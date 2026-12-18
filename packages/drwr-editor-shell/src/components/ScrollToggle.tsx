import { useEffect, useRef, type ReactElement } from "react";

import { nextRangeValueFromWheel } from "./rangeSliderUtils";
import "./ScrollToggle.css";

export type ScrollToggleProps = {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly disabled?: boolean;
  readonly "aria-label": string;
  /** Format the displayed value; defaults to stringifying `value`. */
  readonly formatLabel?: (value: number) => string;
};

/**
 * Compact wheel-step control for toolbar use (e.g. side inset).
 * Scroll up increases; scroll down decreases. Optional ± buttons.
 */
export function ScrollToggle({
  value,
  onChange,
  min,
  max,
  step,
  disabled = false,
  "aria-label": ariaLabel,
  formatLabel,
}: ScrollToggleProps): ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || disabled) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const next = nextRangeValueFromWheel(valueRef.current, event.deltaY, min, max, step);
      if (next !== valueRef.current) onChangeRef.current(next);
    };

    root.addEventListener("wheel", handleWheel, { passive: false });
    return () => root.removeEventListener("wheel", handleWheel);
  }, [disabled, min, max, step]);

  const label = formatLabel !== undefined ? formatLabel(value) : String(value);
  const atMin = value <= min;
  const atMax = value >= max;

  function stepBy(direction: 1 | -1): void {
    if (disabled) return;
    // Wheel up (negative deltaY) increases; map button + to the same direction.
    const deltaY = direction > 0 ? -1 : 1;
    const next = nextRangeValueFromWheel(value, deltaY, min, max, step);
    if (next !== value) onChange(next);
  }

  return (
    <div
      ref={rootRef}
      className="scroll-toggle"
      role="group"
      aria-label={ariaLabel}
      aria-disabled={disabled || undefined}
      data-disabled={disabled ? "true" : undefined}
    >
      <button
        type="button"
        className="scroll-toggle__btn"
        aria-label={`Decrease ${ariaLabel}`}
        disabled={disabled || atMin}
        onClick={() => stepBy(-1)}
      >
        −
      </button>
      <span className="scroll-toggle__value" aria-live="polite">
        {label}
      </span>
      <button
        type="button"
        className="scroll-toggle__btn"
        aria-label={`Increase ${ariaLabel}`}
        disabled={disabled || atMax}
        onClick={() => stepBy(1)}
      >
        +
      </button>
    </div>
  );
}
