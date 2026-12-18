/**
 * Context menu for a custom palette group header (export + plugin items).
 */

import { useEffect, useRef } from "react";

import type { ResolvedContextMenuItem } from "@drwr/core";

import { PluginContextMenuItems } from "./PluginContextMenuItems";
import "./ShapeContextMenu.css";

export interface PaletteGroupContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly exportDisabled: boolean;
  readonly pluginItems?: readonly ResolvedContextMenuItem[];
  readonly onExport: () => void;
  readonly onClose: () => void;
}

export function PaletteGroupContextMenu({
  x,
  y,
  exportDisabled,
  pluginItems = [],
  onExport,
  onClose,
}: PaletteGroupContextMenuProps): React.ReactElement {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      onClose();
    };
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label="Custom group options"
      data-testid="template-group-header-menu"
      style={{ left: x, top: y }}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        disabled={exportDisabled}
        onClick={() => {
          onExport();
          onClose();
        }}
      >
        Export group…
      </button>
      <PluginContextMenuItems items={pluginItems} onClose={onClose} separatorBefore />
    </div>
  );
}
