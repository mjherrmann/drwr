import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  createUpdateDocumentCustomColorsCommand,
  effectiveDocumentCustomColors,
  MAX_DOCUMENT_CUSTOM_COLORS,
  type ResolvedContextMenuItem,
} from "@drwr/core";
import { useDiagramEngine } from "@drwr/react";

import { computePanelPosition, type PanelPosition } from "./popoverPosition";
import { PluginContextMenuItems } from "./PluginContextMenuItems";
import { RangeSlider } from "./RangeSlider";
import "./ColorPicker.css";
import "./ShapeContextMenu.css";

export { computePanelPosition } from "./popoverPosition";

const OPACITY_MIN = 0;
const OPACITY_MAX = 1;
const OPACITY_STEP = 0.05;

type SwatchMenuState = {
  readonly x: number;
  readonly y: number;
  readonly index: number;
  readonly color: string;
  readonly pluginItems: readonly ResolvedContextMenuItem[];
};

function formatOpacityPercent(opacity: number): string {
  return `${Math.round(opacity * 100)}%`;
}

/** Quick colours: row 1 soft spectrum, row 2 hard spectrum (8 cols: white/black + 7 hues). */
export const SOFT_COLOR_PRESETS = [
  "#ffffff",
  "#fecaca",
  "#fed7aa",
  "#fde68a",
  "#bbf7d0",
  "#99f6e4",
  "#bae6fd",
  "#c7d2fe",
  "#000000",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#14b8a6",
  "#3b82f6",
  "#6366f1",
] as const;

export const MAX_CUSTOM_COLORS = MAX_DOCUMENT_CUSTOM_COLORS;

export interface ColorPickerProps {
  readonly value: string;
  readonly onChange: (color: string) => void;
  readonly "aria-label": string;
  /** Current opacity (0–1). Shown on the trigger swatch when set. */
  readonly opacity?: number;
  /**
   * When set with `opacity`, an opacity slider is shown in the colour panel.
   * Opacity stays a separate document field; the UI edits it with the colour.
   */
  readonly onOpacityChange?: (opacity: number) => void;
}

type SelectionKind = "preset" | "custom";

/** Normalize a colour string to lowercase `#rrggbb`, or null if invalid. */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  const hex = withHash.slice(1);
  if (/^[0-9a-fA-F]{3}$/.test(hex)) {
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toLowerCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(hex)) {
    return `#${hex.toLowerCase()}`;
  }
  return null;
}

/** Value safe for `<input type="color">` (always `#rrggbb`). */
export function toColorInputValue(value: string): string {
  return normalizeHex(value) ?? "#000000";
}

function isSoftPreset(color: string): boolean {
  return (SOFT_COLOR_PRESETS as readonly string[]).includes(color);
}

/**
 * Colour control with soft preset swatches (select-only), document-shared custom
 * swatches (editable via hex/RGB). Optional opacity is edited in the panel.
 */
export function ColorPicker({
  value,
  onChange,
  "aria-label": ariaLabel,
  opacity,
  onOpacityChange,
}: ColorPickerProps): React.ReactElement {
  const engine = useDiagramEngine();
  const [open, setOpen] = useState(false);
  const [, setRevision] = useState(0);
  const [hexDraft, setHexDraft] = useState(() => toColorInputValue(value));
  const [selectionKind, setSelectionKind] = useState<SelectionKind | null>(null);
  const [selectedCustomIndex, setSelectedCustomIndex] = useState<number | null>(null);
  const [swatchMenu, setSwatchMenu] = useState<SwatchMenuState | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const swatchMenuRef = useRef<HTMLDivElement>(null);
  const wasOpenRef = useRef(false);
  const panelId = useId();
  const [panelPosition, setPanelPosition] = useState<PanelPosition>({ top: 0, left: 0 });

  const displayValue = toColorInputValue(value);
  const customColors = effectiveDocumentCustomColors(engine.documentStore.getDocument());
  const customColorsKey = customColors.join(",");
  const opacityValue = opacity ?? 1;
  const showOpacity = opacity !== undefined && onOpacityChange !== undefined;
  const customEditable = selectionKind === "custom" && selectedCustomIndex !== null;

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    engine.eventBus.on("document:customColorsChanged", bump);
    engine.eventBus.on("history:changed", bump);
    engine.eventBus.on("document:loaded", bump);
    return () => {
      engine.eventBus.off("document:customColorsChanged", bump);
      engine.eventBus.off("history:changed", bump);
      engine.eventBus.off("document:loaded", bump);
    };
  }, [engine]);

  useEffect(() => {
    setHexDraft(displayValue);
  }, [displayValue]);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!open) return;

    // Keep the custom slot selected while editing its hex/RGB (value lags behind).
    if (
      !justOpened &&
      selectionKind === "custom" &&
      selectedCustomIndex !== null &&
      selectedCustomIndex < customColors.length
    ) {
      return;
    }

    if (isSoftPreset(displayValue)) {
      setSelectionKind("preset");
      setSelectedCustomIndex(null);
      return;
    }
    const customIndex = customColors.indexOf(displayValue);
    if (customIndex >= 0) {
      setSelectionKind("custom");
      setSelectedCustomIndex(customIndex);
      return;
    }
    setSelectionKind(null);
    setSelectedCustomIndex(null);
  }, [open, displayValue, customColorsKey, customColors, selectionKind, selectedCustomIndex]);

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
      const panelRect = panel.getBoundingClientRect();
      setPanelPosition(
        computePanelPosition(triggerRect, panelRect.width, panelRect.height),
      );
    };

    updatePosition();
    window.addEventListener("resize", updatePosition);
    // Capture scroll from nested chrome (e.g. properties panel).
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open, showOpacity, customColors.length]);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (panelRef.current?.contains(target)) return;
      if (swatchMenuRef.current?.contains(target)) return;
      close();
      setSwatchMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        if (swatchMenu !== null) {
          setSwatchMenu(null);
          return;
        }
        close();
      }
    };

    // Capture phase so outside clicks still close even when other UI stops bubbling.
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, close, swatchMenu]);

  useEffect(() => {
    if (swatchMenu === null) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (swatchMenuRef.current?.contains(target)) return;
      setSwatchMenu(null);
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") setSwatchMenu(null);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [swatchMenu]);

  const persistCustomColors = (next: readonly string[]): void => {
    const cmd = createUpdateDocumentCustomColorsCommand(engine.documentStore, next);
    if (!cmd.isNoOp()) engine.execute(cmd);
  };

  const applyToTarget = (color: string): void => {
    const normalized = normalizeHex(color);
    if (normalized === null) return;
    setHexDraft(normalized);
    onChange(normalized);
  };

  const selectPreset = (color: string): void => {
    setSelectionKind("preset");
    setSelectedCustomIndex(null);
    applyToTarget(color);
  };

  const selectCustom = (index: number): void => {
    const color = customColors[index];
    if (color === undefined) return;
    setSelectionKind("custom");
    setSelectedCustomIndex(index);
    applyToTarget(color);
  };

  const updateSelectedCustom = (color: string): void => {
    const normalized = normalizeHex(color);
    if (normalized === null || selectedCustomIndex === null) return;
    const next = customColors.map((entry, index) =>
      index === selectedCustomIndex ? normalized : entry,
    );
    persistCustomColors(next);
    setHexDraft(normalized);
    onChange(normalized);
  };

  const commitHexDraft = (): void => {
    if (!customEditable) {
      setHexDraft(displayValue);
      return;
    }
    const normalized = normalizeHex(hexDraft);
    if (normalized === null) {
      setHexDraft(displayValue);
      return;
    }
    updateSelectedCustom(normalized);
  };

  const addCustomColor = (): void => {
    const seed = normalizeHex(hexDraft) ?? displayValue;
    if (customColors.includes(seed) || customColors.length >= MAX_CUSTOM_COLORS) {
      const existing = customColors.indexOf(seed);
      if (existing >= 0) {
        selectCustom(existing);
      }
      return;
    }
    const next = [...customColors, seed];
    persistCustomColors(next);
    setSelectionKind("custom");
    setSelectedCustomIndex(next.length - 1);
    applyToTarget(seed);
  };

  const removeCustomColor = (index: number): void => {
    if (index < 0 || index >= customColors.length) return;
    const next = customColors.filter((_, i) => i !== index);
    persistCustomColors(next);
    if (selectedCustomIndex === null) return;
    if (selectedCustomIndex === index) {
      setSelectionKind(null);
      setSelectedCustomIndex(null);
      return;
    }
    if (selectedCustomIndex > index) {
      setSelectedCustomIndex(selectedCustomIndex - 1);
    }
  };

  const panel =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={panelRef}
            id={panelId}
            className="color-picker__panel"
            role="dialog"
            aria-label={ariaLabel}
            style={{ top: panelPosition.top, left: panelPosition.left }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <div className="color-picker__section">
              <div className="color-picker__section-label">Quick colours</div>
              <div className="color-picker__swatches" role="list">
                {SOFT_COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    role="listitem"
                    className={
                      selectionKind === "preset" && displayValue === color
                        ? "color-picker__swatch color-picker__swatch--selected"
                        : "color-picker__swatch"
                    }
                    style={{ backgroundColor: color }}
                    aria-label={`Select ${color}`}
                    aria-pressed={selectionKind === "preset" && displayValue === color}
                    onClick={() => selectPreset(color)}
                  />
                ))}
              </div>
            </div>

            <div className="color-picker__section">
              <div className="color-picker__section-label">Custom</div>
              <div className="color-picker__swatches" role="list">
                {customColors.map((color, index) => (
                  <button
                    key={`${color}-${index}`}
                    type="button"
                    role="listitem"
                    className={
                      selectionKind === "custom" && selectedCustomIndex === index
                        ? "color-picker__swatch color-picker__swatch--selected"
                        : "color-picker__swatch"
                    }
                    style={{ backgroundColor: color }}
                    aria-label={`Select custom ${color}`}
                    title="Right-click for options"
                    aria-pressed={selectionKind === "custom" && selectedCustomIndex === index}
                    onClick={() => selectCustom(index)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      setSwatchMenu({
                        x: event.clientX,
                        y: event.clientY,
                        index,
                        color,
                        pluginItems: engine.pluginHost.contextMenuRegistry.resolve(
                          "colorSwatch",
                          {
                            engine,
                            target: { color, index },
                          },
                        ),
                      });
                    }}
                  />
                ))}
                <button
                  type="button"
                  className="color-picker__add"
                  aria-label="Add custom colour"
                  disabled={customColors.length >= MAX_CUSTOM_COLORS}
                  onClick={addCustomColor}
                >
                  +
                </button>
              </div>
              <div className="color-picker__editors">
                <label className="color-picker__hex-field">
                  Hex
                  <input
                    type="text"
                    spellCheck={false}
                    autoComplete="off"
                    aria-label={`${ariaLabel} hex`}
                    value={hexDraft}
                    disabled={!customEditable}
                    onChange={(e) => setHexDraft(e.target.value)}
                    onBlur={commitHexDraft}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commitHexDraft();
                      }
                    }}
                  />
                </label>
                <label className="color-picker__rgb-field">
                  RGB
                  <input
                    type="color"
                    aria-label={`${ariaLabel} RGB`}
                    value={displayValue}
                    disabled={!customEditable}
                    onChange={(e) => updateSelectedCustom(e.target.value)}
                  />
                </label>
              </div>
            </div>

            {showOpacity ? (
              <div className="color-picker__section">
                <label className="color-picker__opacity">
                  <span className="color-picker__section-label color-picker__opacity-row">
                    Opacity
                    <span aria-hidden="true">{formatOpacityPercent(opacityValue)}</span>
                  </span>
                  <RangeSlider
                    className="color-picker__opacity-slider"
                    aria-label={`${ariaLabel} opacity`}
                    min={OPACITY_MIN}
                    max={OPACITY_MAX}
                    step={OPACITY_STEP}
                    value={opacityValue}
                    onChange={onOpacityChange}
                  />
                </label>
              </div>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  const swatchMenuPortal =
    swatchMenu !== null && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={swatchMenuRef}
            className="context-menu"
            role="menu"
            aria-label="Custom colour options"
            data-testid="color-swatch-context-menu"
            style={{ left: swatchMenu.x, top: swatchMenu.y }}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              role="menuitem"
              className="context-menu__item"
              onClick={() => {
                removeCustomColor(swatchMenu.index);
                setSwatchMenu(null);
              }}
            >
              Remove
            </button>
            <PluginContextMenuItems
              items={swatchMenu.pluginItems}
              onClose={() => setSwatchMenu(null)}
              separatorBefore
            />
          </div>,
          document.body,
        )
      : null;

  return (
    <div className="color-picker" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="color-picker__trigger"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((v) => !v)}
      >
        <span
          className="color-picker__trigger-swatch"
          style={{
            backgroundColor: displayValue,
            opacity: opacityValue,
          }}
        />
      </button>
      {panel}
      {swatchMenuPortal}
    </div>
  );
}
