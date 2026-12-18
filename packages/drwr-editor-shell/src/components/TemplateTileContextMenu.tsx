/**
 * Context menu for a template palette tile (delete / move + plugin items).
 */

import { useEffect, useRef } from "react";

import type { CustomPaletteGroup, CustomPaletteGroupId, ResolvedContextMenuItem } from "@drwr/core";

import { PluginContextMenuItems } from "./PluginContextMenuItems";
import "./ShapeContextMenu.css";

export interface TemplateTileContextMenuProps {
  readonly x: number;
  readonly y: number;
  readonly currentGroupId: CustomPaletteGroupId | null;
  readonly groups: readonly CustomPaletteGroup[];
  readonly pluginItems?: readonly ResolvedContextMenuItem[];
  readonly onDelete: () => void;
  readonly onMoveToTemplates: () => void;
  readonly onMoveToGroup: (groupId: CustomPaletteGroupId) => void;
  readonly onMoveToNewGroup: () => void;
  readonly onClose: () => void;
}

export function TemplateTileContextMenu({
  x,
  y,
  currentGroupId,
  groups,
  pluginItems = [],
  onDelete,
  onMoveToTemplates,
  onMoveToGroup,
  onMoveToNewGroup,
  onClose,
}: TemplateTileContextMenuProps): React.ReactElement {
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

  const otherGroups = groups.filter((group) => group.id !== currentGroupId);

  return (
    <div
      ref={menuRef}
      className="context-menu"
      role="menu"
      aria-label="Template options"
      data-testid="template-tile-context-menu"
      style={{ left: x, top: y }}
    >
      {currentGroupId !== null ? (
        <button
          type="button"
          role="menuitem"
          className="context-menu__item"
          onClick={() => {
            onMoveToTemplates();
            onClose();
          }}
        >
          Move to Templates
        </button>
      ) : null}
      {otherGroups.map((group) => (
        <button
          key={String(group.id)}
          type="button"
          role="menuitem"
          className="context-menu__item"
          onClick={() => {
            onMoveToGroup(group.id);
            onClose();
          }}
        >
          Move to {group.name}
        </button>
      ))}
      <button
        type="button"
        role="menuitem"
        className="context-menu__item"
        onClick={() => {
          onMoveToNewGroup();
          onClose();
        }}
      >
        Move to new group…
      </button>
      <div className="context-menu__separator" role="separator" />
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
      <PluginContextMenuItems items={pluginItems} onClose={onClose} separatorBefore />
    </div>
  );
}
