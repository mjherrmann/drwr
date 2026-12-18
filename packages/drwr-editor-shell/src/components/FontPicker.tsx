import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import {
  FONTSOURCE_LABEL_OPTIONS,
  type LabelFontOption,
} from "../fonts";
import { computePanelPosition, type PanelPosition } from "./popoverPosition";
import { nextIndexFromWheel } from "./wheelIndexUtils";
import "./FontPicker.css";

/** Generic CSS keyword stacks (not loaded as webfonts). */
const GENERIC_LABEL_FONT_OPTIONS: readonly LabelFontOption[] = [
  { value: "sans-serif", label: "Sans Serif" },
  { value: "serif", label: "Serif" },
  { value: "monospace", label: "Monospace" },
];

/** Safe default when selection has no agreed family. */
export const DEFAULT_LABEL_FONT_OPTION: LabelFontOption = {
  value: "sans-serif",
  label: "Sans Serif",
};

/** Common system / web-safe stacks (not loaded as webfonts). */
const SYSTEM_LABEL_FONT_OPTIONS: readonly LabelFontOption[] = [
  { value: "Arial, Helvetica, sans-serif", label: "Arial" },
  { value: "Georgia, 'Times New Roman', serif", label: "Georgia" },
  { value: "'Times New Roman', Times, serif", label: "Times New Roman" },
  { value: "'Courier New', Courier, monospace", label: "Courier New" },
  { value: "Verdana, Geneva, sans-serif", label: "Verdana" },
  {
    value: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    label: "System",
  },
];

/** Full picker list: generics + Fontsource metadata + system stacks. */
export const LABEL_FONT_OPTIONS: readonly LabelFontOption[] = [
  ...GENERIC_LABEL_FONT_OPTIONS,
  ...FONTSOURCE_LABEL_OPTIONS,
  ...SYSTEM_LABEL_FONT_OPTIONS,
];

export type LabelFontFamily = LabelFontOption["value"];

export type FontPickerProps = {
  readonly value: string;
  readonly onChange: (fontFamily: string) => void;
  readonly "aria-label": string;
};

function optionFor(value: string): LabelFontOption {
  return (
    LABEL_FONT_OPTIONS.find((option) => option.value === value) ??
    DEFAULT_LABEL_FONT_OPTION
  );
}

/**
 * Dropdown font-family picker — options render in their own typeface.
 * Wheel over the closed control cycles fonts; open panel scrolls normally.
 * Escape / outside click closes the panel.
 */
export function FontPicker({
  value,
  onChange,
  "aria-label": ariaLabel,
}: FontPickerProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [panelPosition, setPanelPosition] = useState<PanelPosition>({ top: 0, left: 0 });
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const valueRef = useRef(value);
  valueRef.current = value;
  const openRef = useRef(open);
  openRef.current = open;
  const panelId = useId();
  const selected = optionFor(value);

  const close = useCallback((): void => {
    setOpen(false);
  }, []);

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = (): void => {
      const trigger = triggerRef.current;
      const panel = panelRef.current;
      if (!trigger || !panel) return;
      const triggerRect = trigger.getBoundingClientRect();
      const rootFontPx = Number.parseFloat(
        getComputedStyle(document.documentElement).fontSize,
      );
      const minRemPx = Number.isFinite(rootFontPx) ? rootFontPx * 11 : 176;
      panel.style.minWidth = `${Math.max(triggerRect.width, minRemPx)}px`;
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
  }, [open]);

  useEffect(() => {
    if (!open) return;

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
  }, [open, close]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const handleWheel = (event: WheelEvent): void => {
      // Open panel uses native overflow scroll; only cycle when closed.
      if (openRef.current) return;
      if (event.deltaY === 0) return;
      event.preventDefault();
      const list = LABEL_FONT_OPTIONS;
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

  const select = (next: string): void => {
    onChange(next);
    close();
  };

  const panel =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="font-picker__panel"
            role="listbox"
            aria-label={ariaLabel}
            style={{ top: panelPosition.top, left: panelPosition.left }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {LABEL_FONT_OPTIONS.map((option) => {
              const active = option.value === selected.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  className={
                    active
                      ? "font-picker__option font-picker__option--selected"
                      : "font-picker__option"
                  }
                  aria-selected={active}
                  style={{ fontFamily: option.value }}
                  onClick={() => select(option.value)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="font-picker">
      <button
        ref={triggerRef}
        type="button"
        className="font-picker__trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        title={selected.label}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="font-picker__sample" style={{ fontFamily: selected.value }}>
          {selected.label}
        </span>
      </button>
      {panel}
    </div>
  );
}
