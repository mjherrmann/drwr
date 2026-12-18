/**
 * Module-level Connect_Preview_State.
 *
 * Connection_Tool writes the transient drag preview here during a connect
 * gesture; the Connect_Overlay_Renderer reads a snapshot each render pass. The
 * shape is owned by `@drwr/core` (`ConnectPreviewState`) so the event map stays
 * plugin-agnostic while the values are produced by this plugin.
 */

import type { ConnectPreviewState } from "@drwr/core";

let preview: ConnectPreviewState | null = null;

/** Current connect-drag preview, or `null` when no drag is in progress. */
export function getConnectPreviewState(): ConnectPreviewState | null {
  return preview;
}

/** Replace the connect-drag preview (pass `null` to clear). */
export function setConnectPreviewState(next: ConnectPreviewState | null): void {
  preview = next;
}

/** Clear the connect-drag preview. */
export function clearConnectPreviewState(): void {
  preview = null;
}
