/** Stable action ids for buttons and keyboard handlers. */
export type ShortcutActionId =
  | "undo"
  | "redo"
  | "delete"
  | "copy"
  | "cut"
  | "pan-arrow-left"
  | "pan-arrow-right"
  | "pan-arrow-up"
  | "pan-arrow-down"
  | "pan-space-drag";

/** Platform-neutral key binding. `mod` = Cmd on macOS, Ctrl elsewhere. */
export interface KeyChord {
  readonly key: string;
  readonly mod?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
}

/** Screen-space pan distance applied per arrow-key pan event. */
export const ARROW_PAN_DELTA_PX = 40;

export const SHORTCUT_REGISTRY: Readonly<
  Record<ShortcutActionId, readonly KeyChord[]>
> = {
  undo: [{ mod: true, key: "z" }],
  redo: [
    { mod: true, shift: true, key: "z" },
    { mod: true, key: "y" },
  ],
  delete: [{ key: "Delete" }, { key: "Backspace" }],
  copy: [{ mod: true, key: "c" }],
  cut: [{ mod: true, key: "x" }],
  "pan-arrow-left": [{ key: "ArrowLeft" }],
  "pan-arrow-right": [{ key: "ArrowRight" }],
  "pan-arrow-up": [{ key: "ArrowUp" }],
  "pan-arrow-down": [{ key: "ArrowDown" }],
  /** Discoverability / hints only — Space+drag pan is handled on the pointer path. */
  "pan-space-drag": [{ key: " " }],
};

export function getPrimaryChord(action: ShortcutActionId): KeyChord {
  return SHORTCUT_REGISTRY[action][0]!;
}

export function getChords(action: ShortcutActionId): readonly KeyChord[] {
  return SHORTCUT_REGISTRY[action];
}
