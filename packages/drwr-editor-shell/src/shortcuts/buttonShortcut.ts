import { formatAriaKeyShortcuts, formatShortcutHint } from "./formatShortcutHint";
import {
  getChords,
  getPrimaryChord,
  type ShortcutActionId,
} from "./shortcutRegistry";

/** Native title tooltip: "Undo (⌘Z)". */
export function buildButtonTooltip(
  label: string,
  action?: ShortcutActionId,
): string {
  if (action === undefined) return label;
  const hint = formatShortcutHint(getPrimaryChord(action));
  return `${label} (${hint})`;
}

export interface ButtonShortcutA11y {
  readonly "aria-label": string;
  readonly "aria-keyshortcuts"?: string;
}

/** Accessible name includes hint; aria-keyshortcuts lists all chords. */
export function buildButtonA11y(
  label: string,
  action?: ShortcutActionId,
): ButtonShortcutA11y {
  if (action === undefined) return { "aria-label": label };
  const hint = formatShortcutHint(getPrimaryChord(action));
  return {
    "aria-label": `${label}, ${hint}`,
    "aria-keyshortcuts": formatAriaKeyShortcuts(getChords(action)),
  };
}
