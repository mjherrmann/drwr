/**
 * Product auth injected by `@drwr/app` — editor-shell must not import `@drwr/auth`.
 */

export type EditorAuthBridge = {
  readonly isSignedIn: () => boolean;
  readonly signOut: () => void | Promise<void>;
  readonly subscribe: (
    listener: (session: { readonly isSignedIn: boolean }) => void,
  ) => () => void;
};

let bridge: EditorAuthBridge | null = null;

export function setEditorAuthBridge(next: EditorAuthBridge): void {
  bridge = next;
}

export function getEditorAuthBridge(): EditorAuthBridge | null {
  return bridge;
}

export function resetEditorAuthBridgeForTests(): void {
  bridge = null;
}