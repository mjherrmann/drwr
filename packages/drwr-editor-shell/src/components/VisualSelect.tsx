import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import { computePanelPosition, type PanelPosition } from "./popoverPosition";
import { nextIndexFromWheel } from "./wheelIndexUtils";
import "./VisualSelect.css";

export type VisualSelectOption<T extends string> = {
  readonly value: T;
  /** Accessible name for the option (and fallback for the trigger). */
  readonly label: string;
  readonly icon: ReactNode;
};

export type VisualSelectVariant = "dropdown" | "palette";

export type VisualSelectProps<T extends string> = {
  readonly value: T;
  readonly options: readonly VisualSelectOption<T>[];
  readonly onChange: (value: T) => void;
  readonly "aria-label": string;
  /**
   * `dropdown` (default): compact trigger + popover panel.
   * `palette`: always-visible row of icon options (selection tools).
   */
  readonly variant?: VisualSelectVariant;
  /** Optional class on the root (e.g. compact header layout). */
  readonly className?: string;
};

/**
 * Visual (icon) options for stroke type, arrow heads, routing, etc.
 * Mouse wheel over the control cycles the selected option.
 */
export function VisualSelect<T extends string>({
  value,
  options,
  onChange,
  "aria-label": ariaLabel,
  variant = "dropdown",
  className,
}: VisualSelectProps<T>): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState<PanelPosition>({ top: 0, left: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const valueRef = useRef(value);
  valueRef.current = value;
  const panelId = useId();
  const selected = options.find((option) => option.value === value) ?? options[0];
  const isPalette = variant === "palette";

  const close = useCallback((): void => {
    setOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (!open || isPalette) return;

    const updatePosition = (): void => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) return;
      const triggerRect = trigger.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      setPanelPosition(
        computePanelPosition(triggerRect, panelRect.width, panelRect.height),
      );
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, isPalette, options.length]);

  useEffect(() => {
    if (!open || isPalette) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      close();
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, close, isPalette]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const handleWheel = (event: WheelEvent): void => {
      if (event.deltaY === 0) return;
      event.preventDefault();
      const list = optionsRef.current;
      if (list.length === 0) return;
      const currentIndex = list.findIndex((option) => option.value === valueRef.current);
      const from = currentIndex >= 0 ? currentIndex : 0;
      const next = nextIndexFromWheel(from, event.deltaY, list.length);
      if (next === from) return;
      const option = list[next];
      if (option) onChangeRef.current(option.value);
    };

    root.addEventListener("wheel", handleWheel, { passive: false });
    return () => root.removeEventListener("wheel", handleWheel);
  }, []);

  const select = (next: T): void => {
    onChange(next);
    close();
  };

  const optionButtons = options.map((option) => {
    const active = option.value === value;
    return (
      <button
        key={option.value}
        type="button"
        role="option"
        className={
          active
            ? "visual-select__option visual-select__option--selected"
            : "visual-select__option"
        }
        aria-selected={active}
        aria-label={option.label}
        title={option.label}
        onClick={() => select(option.value)}
      >
        <span className="visual-select__icon" aria-hidden="true">
          {option.icon}
        </span>
      </button>
    );
  });

  const rootClass = [
    "visual-select",
    isPalette ? "visual-select--palette" : null,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  if (isPalette) {
    return (
      <div
        ref={rootRef}
        className={rootClass}
        role="listbox"
        aria-label={ariaLabel}
      >
        {optionButtons}
      </div>
    );
  }

  const panel =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="visual-select__panel"
            role="listbox"
            aria-label={ariaLabel}
            style={{ top: panelPosition.top, left: panelPosition.left }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {optionButtons}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className={rootClass}>
      <button
        ref={triggerRef}
        type="button"
        className="visual-select__trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={selected?.label}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="visual-select__icon" aria-hidden="true">
          {selected?.icon}
        </span>
      </button>
      {panel}
    </div>
  );
}
