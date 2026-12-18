import type { KeyChord, ShortcutActionId } from "./shortcutRegistry";
import { SHORTCUT_REGISTRY } from "./shortcutRegistry";
import { isMacOS } from "./useDiagramKeyboardShortcuts";

export function chordMatchesEvent(
  event: KeyboardEvent,
  chord: KeyChord,
  mac: boolean = isMacOS(),
): boolean {
  const mod = mac ? event.metaKey : event.ctrlKey;
  if (Boolean(chord.mod) !== mod) return false;
  if (Boolean(chord.shift) !== event.shiftKey) return false;
  if (Boolean(chord.alt) !== event.altKey) return false;
  return event.key.toLowerCase() === chord.key.toLowerCase();
}

/** First matching action for a keydown, or null. */
export function matchShortcutAction(event: KeyboardEvent): ShortcutActionId | null {
  for (const [action, chords] of Object.entries(SHORTCUT_REGISTRY) as [
    ShortcutActionId,
    readonly KeyChord[],
  ][]) {
    if (chords.some((chord) => chordMatchesEvent(event, chord))) return action;
  }
  return null;
}
