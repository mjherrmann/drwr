/**
 * Context menu for a document tab (plugin items + edit metadata / delete).
 */

import { useEffect, useRef } from "react";

import type { ResolvedContextMenuItem } from "@drwr/core";

import { PluginContextMenuItems } from "./PluginContextMenuItems";
import "./ShapeContextMenu.css";

export interface TabContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly pluginItems?: readonly ResolvedContextMenuItem[];
  readonly onEditMeta: () => void;
  readonly onDelete: () => void;
  readonly onClose: () => void;
}

export function TabContextMenu({
  x,
  y,
  pluginItems = [],
  onEditMeta,
  onDelete,
  onClose,
}: TabContextMenuProps): React.ReactElement {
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
      aria-label="Document tab options"
      data-testid="tab-context-menu"
      style={{ left: x, top: y }}
    >
      <PluginContextMenuItems items={pluginItems} onClose={onClose} />
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={() => {
          onEditMeta();
          onClose();
        }}
      >
        Edit description & tags
      </button>
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={() => {
          onDelete();
          onClose();
        }}
      >
        Delete
      </button>
    </div>
  );
}

