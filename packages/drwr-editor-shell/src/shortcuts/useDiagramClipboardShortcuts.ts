/**
 * Editor-wide copy / cut keyboard shortcuts for diagram selection clipboard.
 */

import { useEffect, useRef } from "react";

import {
  buildSelectionClipboardPayload,
  createDeleteSelectionCommand,
  DIAGRAM_CLIPBOARD_MIME,
  DIAGRAM_CLIPBOARD_TEXT_FALLBACK,
  type IDiagramEngine,
  type SelectionClipboardPayload,
} from "@drwr/core";

import { matchShortcutAction } from "./matchKeyboardEvent";
import {
  isTextInputTarget,
  type DiagramKeyboardShortcutsOptions,
} from "./useDiagramKeyboardShortcuts";

const EMPTY_SELECTION = { nodeIds: [], connectorIds: [], groupIds: [] } as const;

type ClipboardWriter = (payload: SelectionClipboardPayload) => Promise<boolean>;

function canUseClipboardWrite(): boolean {
  return (
    typeof navigator !== "undefined" &&
    navigator.clipboard?.write !== undefined &&
    typeof ClipboardItem !== "undefined"
  );
}

async function writeViaClipboardApi(payload: SelectionClipboardPayload): Promise<boolean> {
  if (!canUseClipboardWrite()) return false;
  const json = JSON.stringify(payload);
  try {
    const item = new ClipboardItem({
      [DIAGRAM_CLIPBOARD_MIME]: new Blob([json], { type: DIAGRAM_CLIPBOARD_MIME }),
      "text/plain": new Blob([DIAGRAM_CLIPBOARD_TEXT_FALLBACK], {
        type: "text/plain",
      }),
    });
    await navigator.clipboard.write([item]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Fallback: stash JSON and fire a synthetic `copy` so a listener can
 * `clipboardData.setData` for custom MIME (ClipboardItem often rejects it).
 */
function writeViaPendingCopy(
  payload: SelectionClipboardPayload,
  pendingRef: { current: string | null },
): boolean {
  pendingRef.current = JSON.stringify(payload);
  try {
    const ok = document.execCommand("copy");
    if (!ok) {
      pendingRef.current = null;
      return false;
    }
    // Listener clears pending on success; if still set, treat as failure.
    if (pendingRef.current !== null) {
      pendingRef.current = null;
      return false;
    }
    return true;
  } catch {
    pendingRef.current = null;
    return false;
  }
}

async function defaultWriteClipboard(
  payload: SelectionClipboardPayload,
  pendingRef: { current: string | null },
): Promise<boolean> {
  if (await writeViaClipboardApi(payload)) return true;
  return writeViaPendingCopy(payload, pendingRef);
}

function selectionIsEmpty(engine: IDiagramEngine): boolean {
  const selection = engine.getSelection();
  return selection.nodeIds.length === 0 && selection.connectorIds.length === 0;
}

/**
 * Copy / cut selection to the system clipboard; cut also deletes after a
 * successful write. No-ops for empty selection and text-input focus.
 */
export function useDiagramClipboardShortcuts(
  engine: IDiagramEngine,
  options: DiagramKeyboardShortcutsOptions & {
    readonly writeClipboard?: ClipboardWriter;
  } = {},
): void {
  const { target, disabled = false, writeClipboard } = options;
  const pendingPayloadRef = useRef<string | null>(null);
  const writeClipboardRef = useRef(writeClipboard);
  writeClipboardRef.current = writeClipboard;

  useEffect(() => {
    if (disabled) return;
    const listenerTarget: EventTarget = target ?? window;

    const flushPendingToClipboardEvent = (event: Event): void => {
      const pending = pendingPayloadRef.current;
      if (pending === null) return;
      const e = event as ClipboardEvent;
      if (e.clipboardData === null) return;
      e.clipboardData.setData(DIAGRAM_CLIPBOARD_MIME, pending);
      e.clipboardData.setData("text/plain", DIAGRAM_CLIPBOARD_TEXT_FALLBACK);
      e.preventDefault();
      pendingPayloadRef.current = null;
    };

    const writePayload = async (
      payload: SelectionClipboardPayload,
    ): Promise<boolean> => {
      const custom = writeClipboardRef.current;
      if (custom !== undefined) return custom(payload);
      return defaultWriteClipboard(payload, pendingPayloadRef);
    };

    const handleKeyDown = (event: Event): void => {
      const e = event as KeyboardEvent;
      if (isTextInputTarget(e.target)) return;

      const action = matchShortcutAction(e);
      if (action !== "copy" && action !== "cut") return;
      if (selectionIsEmpty(engine)) return;

      const payload = buildSelectionClipboardPayload(
        engine.pluginHost.nodeRegistry,
        engine.documentStore.getDocument(),
        engine.getSelection(),
      );
      if (payload === null) return;

      e.preventDefault();

      void (async () => {
        const wrote = await writePayload(payload);
        if (!wrote) return;
        if (action !== "cut") return;

        const deleteCmd = createDeleteSelectionCommand(
          engine.documentStore,
          engine.getSelection(),
          engine.pluginHost.nodeRegistry,
        );
        if (!deleteCmd.isNoOp()) {
          engine.execute(deleteCmd);
        }
        engine.setSelection(EMPTY_SELECTION);
      })();
    };

    listenerTarget.addEventListener("keydown", handleKeyDown);
    listenerTarget.addEventListener("copy", flushPendingToClipboardEvent);
    listenerTarget.addEventListener("cut", flushPendingToClipboardEvent);
    return () => {
      listenerTarget.removeEventListener("keydown", handleKeyDown);
      listenerTarget.removeEventListener("copy", flushPendingToClipboardEvent);
      listenerTarget.removeEventListener("cut", flushPendingToClipboardEvent);
    };
  }, [engine, target, disabled]);
}
