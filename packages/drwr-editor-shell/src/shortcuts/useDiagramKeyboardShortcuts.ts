import { useEffect } from "react";

import { ViewportController, type IDiagramEngine } from "@drwr/core";

import { matchShortcutAction } from "./matchKeyboardEvent";
import { ARROW_PAN_DELTA_PX } from "./shortcutRegistry";

export interface DiagramKeyboardShortcutsOptions {
  /** Root element to attach the listener to; defaults to `window`. */
  readonly target?: EventTarget;
  /** When true, shortcuts are ignored (e.g. a modal is open). */
  readonly disabled?: boolean;
}

/** True when the OS is macOS, so the meta key selects modifier shortcuts. */
export function isMacOS(): boolean {
  if (typeof navigator === "undefined") return false;
  const platform =
    (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    "";
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/**
 * True when the event originated from a text-editing control, where the browser's
 * native undo must take precedence over diagram undo (Requirement 14.1, Property 10c).
 */
export function isTextInputTarget(target: EventTarget | null): boolean {
  if (target === null || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  // Attribute check covers jsdom and browsers where the IDL flag lags the attr.
  const contentEditable = target.getAttribute("contenteditable");
  if (contentEditable !== null && contentEditable !== "false") return true;
  if (target.closest(".code-block-editor, .cm-editor") !== null) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

/**
 * Editor-wide undo/redo and arrow-key pan shortcuts.
 *
 * - Undo: Ctrl+Z (Cmd+Z on macOS) when {@link IDiagramEngine.canUndo} is true.
 * - Redo: Ctrl+Shift+Z / Ctrl+Y (Cmd variants) when {@link IDiagramEngine.canRedo} is true.
 * - Arrow pan: pans the viewport by {@link ARROW_PAN_DELTA_PX} per key event (incl. repeat).
 *
 * `preventDefault` is only called when the engine actually performs the action, so
 * native browser behavior is preserved inside text inputs and when the guard blocks
 * the action (Requirement 14.2).
 */
export function useDiagramKeyboardShortcuts(
  engine: IDiagramEngine,
  options: DiagramKeyboardShortcutsOptions = {},
): void {
  const { target, disabled = false } = options;

  useEffect(() => {
    if (disabled) return;
    const listenerTarget: EventTarget = target ?? window;
    const viewport = new ViewportController(engine);

    const handleKeyDown = (event: Event): void => {
      const e = event as KeyboardEvent;
      if (isTextInputTarget(e.target)) return;

      const action = matchShortcutAction(e);
      if (action === "undo" && engine.canUndo()) {
        e.preventDefault();
        engine.undo();
      } else if (action === "redo" && engine.canRedo()) {
        e.preventDefault();
        engine.redo();
      } else if (action === "pan-arrow-left") {
        e.preventDefault();
        viewport.panByScreenDelta(-ARROW_PAN_DELTA_PX, 0);
      } else if (action === "pan-arrow-right") {
        e.preventDefault();
        viewport.panByScreenDelta(ARROW_PAN_DELTA_PX, 0);
      } else if (action === "pan-arrow-up") {
        e.preventDefault();
        viewport.panByScreenDelta(0, -ARROW_PAN_DELTA_PX);
      } else if (action === "pan-arrow-down") {
        e.preventDefault();
        viewport.panByScreenDelta(0, ARROW_PAN_DELTA_PX);
      }
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    return () => listenerTarget.removeEventListener("keydown", handleKeyDown);
  }, [engine, target, disabled]);
}
