import { useCallback, useEffect, useRef, useState, type ReactElement } from "react";

import { subscribeOpenSettingsRequest } from "../features/settingsFocus";
import { useToast } from "../toast/ToastProvider";
import { PluginsSection } from "./PluginsSection";
import { UiSlotHost } from "./uiSlots/UiSlotHost";
import "./SettingsMenu.css";

/**
 * TopBar Settings popover: Plugins_Section with outside-click and Escape dismiss.
 * Plugin `settings.section` contributions render after the install list.
 */
export function SettingsMenu(): ReactElement {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const closeMenu = useCallback((): void => {
    setOpen(false);
  }, []);

  useEffect(() => {
    return subscribeOpenSettingsRequest(() => {
      setOpen(true);
    });
  }, []);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (menuRef.current?.contains(target)) return;
      closeMenu();
    };

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") closeMenu();
    };

    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, closeMenu]);

  return (
    <div className="settings-menu" ref={menuRef}>
      <button
        type="button"
        className="settings-menu__trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label="Settings"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={() => setOpen((value) => !value)}
      >
        Settings
      </button>
      {open ? (
        <div
          className="settings-menu__panel"
          role="dialog"
          aria-label="Settings"
        >
          <h2 className="settings-menu__heading">Plugins</h2>
          <PluginsSection />
          <UiSlotHost slot="settings.section" showToast={showToast} />
        </div>
      ) : null}
    </div>
  );
}
