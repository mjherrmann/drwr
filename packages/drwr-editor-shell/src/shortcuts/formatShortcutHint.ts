import type { KeyChord } from "./shortcutRegistry";
import { isMacOS } from "./useDiagramKeyboardShortcuts";

function formatKeyLabel(key: string): string {
  if (key.length === 1) return key.toUpperCase();
  return key;
}

function formatMacHint(chord: KeyChord): string {
  let hint = "";
  if (chord.mod) hint += "⌘";
  if (chord.shift) hint += "⇧";
  if (chord.alt) hint += "⌥";
  hint += formatKeyLabel(chord.key);
  return hint;
}

function formatNonMacHint(chord: KeyChord): string {
  const parts: string[] = [];
  if (chord.mod) parts.push("Ctrl");
  if (chord.shift) parts.push("Shift");
  if (chord.alt) parts.push("Alt");
  parts.push(formatKeyLabel(chord.key));
  return parts.join("+");
}

function formatAriaChord(chord: KeyChord, mac: boolean): string {
  const parts: string[] = [];
  if (chord.mod) parts.push(mac ? "Meta" : "Control");
  if (chord.shift) parts.push("Shift");
  if (chord.alt) parts.push("Alt");
  parts.push(formatKeyLabel(chord.key));
  return parts.join("+");
}

/** Visible tooltip hint, e.g. "⌘Z" or "Ctrl+Shift+Z". */
export function formatShortcutHint(
  chord: KeyChord,
  mac: boolean = isMacOS(),
): string {
  return mac ? formatMacHint(chord) : formatNonMacHint(chord);
}

/** WAI-ARIA keyshortcuts value, e.g. "Control+Shift+Z Control+Y". */
export function formatAriaKeyShortcuts(
  chords: readonly KeyChord[],
  mac: boolean = isMacOS(),
): string {
  return chords.map((chord) => formatAriaChord(chord, mac)).join(" ");
}
