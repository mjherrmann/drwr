import { useEffect, useRef, type SelectHTMLAttributes } from "react";

import { nextIndexFromWheel } from "./wheelIndexUtils";

export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "onChange"> & {
  readonly onChange: (value: string) => void;
};

/**
 * Native select that also cycles options via mouse wheel while the pointer is over it.
 */
export function Select({
  onChange,
  disabled,
  children,
  ...rest
}: SelectProps): React.ReactElement {
  const selectRef = useRef<HTMLSelectElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const select = selectRef.current;
    if (!select || disabled) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const { selectedIndex, options } = select;
      const next = nextIndexFromWheel(selectedIndex, event.deltaY, options.length);
      if (next === selectedIndex) return;
      const option = options.item(next);
      if (option) onChangeRef.current(option.value);
    };

    select.addEventListener("wheel", handleWheel, { passive: false });
    return () => select.removeEventListener("wheel", handleWheel);
  }, [disabled]);

  return (
    <select
      {...rest}
      ref={selectRef}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    >
      {children}
    </select>
  );
}
