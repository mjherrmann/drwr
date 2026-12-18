import { useEffect, useRef, type InputHTMLAttributes } from "react";

import { nextRangeValueFromWheel } from "./rangeSliderUtils";

export type RangeSliderProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "type" | "value" | "onChange" | "min" | "max" | "step"
> & {
  readonly value: number;
  readonly onChange: (value: number) => void;
  readonly min: number;
  readonly max: number;
  readonly step: number;
};

/**
 * Range input that also adjusts via mouse wheel while the pointer is over it
 * or its parent label.
 */
export function RangeSlider({
  value,
  onChange,
  min,
  max,
  step,
  disabled,
  ...rest
}: RangeSliderProps): React.ReactElement {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const input = inputRef.current;
    if (!input || disabled) return;

    // Attach to closest label (or the input itself) so the entire slider row
    // including its caption is a valid scroll-to-adjust hit area.
    const target = input.closest("label") ?? input;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const next = nextRangeValueFromWheel(
        Number(input.value),
        event.deltaY,
        min,
        max,
        step,
      );
      if (next !== Number(input.value)) onChangeRef.current(next);
    };

    target.addEventListener("wheel", handleWheel as EventListener, { passive: false });
    return () => target.removeEventListener("wheel", handleWheel as EventListener);
  }, [disabled, min, max, step]);

  return (
    <input
      {...rest}
      ref={inputRef}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  );
}
