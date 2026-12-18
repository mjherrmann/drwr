/**
 * Renders plugin-resolved context-menu items (and an optional leading separator).
 */

import type { ResolvedContextMenuItem } from "@drwr/core";

export interface PluginContextMenuItemsProps {
  readonly items: readonly ResolvedContextMenuItem[];
  readonly onClose: () => void;
  /** When true and items exist, render a separator before the plugin items. */
  readonly separatorBefore?: boolean;
}

export function PluginContextMenuItems({
  items,
  onClose,
  separatorBefore = false,
}: PluginContextMenuItemsProps): React.ReactElement | null {
  if (items.length === 0) return null;

  return (
    <>
      {separatorBefore ? <div className="context-menu__separator" role="separator" /> : null}
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          role="menuitem"
          className="context-menu__item"
          disabled={item.disabled === true}
          onClick={() => {
            void item.run();
            onClose();
          }}
        >
          {item.label}
        </button>
      ))}
    </>
  );
}
