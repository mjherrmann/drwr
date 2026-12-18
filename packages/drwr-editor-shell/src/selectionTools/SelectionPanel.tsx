/**
 * FloatingPanel Tool_Library_Component for selection actions.
 * Mounted in the top-locked Floating_Panel_Host dock above align/distribute.
 *
 * Contains: Copy Style, Paste Style (format painter), Group, Ungroup,
 * Lock/Unlock (long-press ~1s with circular progress ring).
 */

import { useCallback, useEffect, useState } from "react";

import {
  countTopLayerGroupableTargets,
  createGroupSelectionCommand,
  createLockSelectionCommand,
  createUngroupSelectionCommand,
  createUnlockSelectionCommand,
  isLockedUnitSelection,
  isUngroupableSelection,
  resolveSelectionLeafNodes,
  SELECT_TOOL_ID,
} from "@drwr/core";
import {
  copyStyleFrom,
  FORMAT_PAINT_DRAG_TOOL_ID,
  getFormatPainterClipboard,
} from "@drwr/plugin-format-painter";
import { useActiveTool, type SelectionToolUiProps } from "@drwr/react";

import { executeSelectionToolCommit } from "../analytics";
import { useIsolateFromDiagramHost } from "../components/useIsolateFromDiagramHost";
import { HoldProgressRing } from "./HoldProgressRing";
import { useLongPressHold } from "./useLongPressHold";
import "./SelectionPanel.css";

function selectionCancelToken(selection: SelectionToolUiProps["selection"]): string {
  return [
    selection.nodeIds.join(","),
    selection.connectorIds.join(","),
    selection.groupIds.join(","),
  ].join("|");
}

/**
 * Selection actions floating toolbar. Host applicability is
 * minSelectedCount ≥ 1 + category union; hides when no control applies.
 */
export function SelectionPanel({
  tool,
  selection,
  engine,
}: SelectionToolUiProps): React.ReactElement | null {
  const [panelEl, setPanelEl] = useState<HTMLDivElement | null>(null);
  const [, setRevision] = useState(0);

  useIsolateFromDiagramHost(panelEl);

  useEffect(() => {
    const bump = (): void => setRevision((v) => v + 1);
    const events = [
      "selection:changed",
      "history:changed",
    ] as const;
    for (const event of events) {
      engine.eventBus.on(event, bump);
    }
    return () => {
      for (const event of events) {
        engine.eventBus.off(event, bump);
      }
    };
  }, [engine]);

  const document = engine.documentStore.getDocument();
  const canGroup = countTopLayerGroupableTargets(selection, document) >= 2;
  const canUngroup = isUngroupableSelection(selection, document);
  const lockedUnit = isLockedUnitSelection(selection, document);
  const selectionNonEmpty =
    selection.nodeIds.length > 0 ||
    selection.connectorIds.length > 0 ||
    selection.groupIds.length > 0;
  const canLock = selectionNonEmpty && !lockedUnit;
  const canUnlock = lockedUnit;
  const cancelToken = selectionCancelToken(selection);

  // --- Format painter ---
  const clipboardHolder = getFormatPainterClipboard(engine);
  const hasClipboard = clipboardHolder?.current !== null;
  const activeTool = useActiveTool();
  const isPaintActive = activeTool === FORMAT_PAINT_DRAG_TOOL_ID;

  const canCopyStyle =
    selection.nodeIds.length === 1 || selection.connectorIds.length === 1;

  const runFormatPainter = useCallback(() => {
    if (clipboardHolder === undefined) return;

    // Toggle off if already in paint mode
    if (isPaintActive) {
      engine.pluginHost.toolRegistry.setActiveToolId(SELECT_TOOL_ID);
      return;
    }

    if (hasClipboard) {
      // Already have styles — activate paste tool
      engine.pluginHost.toolRegistry.setActiveToolId(FORMAT_PAINT_DRAG_TOOL_ID);
    } else if (canCopyStyle) {
      // Copy from selection, then activate paste tool
      const doc = engine.documentStore.getDocument();
      if (selection.nodeIds.length === 1) {
        const node = doc.nodes.find((n) => n.id === selection.nodeIds[0]);
        if (node !== undefined) {
          clipboardHolder.current = copyStyleFrom({ kind: "node", node });
        }
      } else if (selection.connectorIds.length === 1) {
        const connector = doc.connectors.find(
          (c) => c.id === selection.connectorIds[0],
        );
        if (connector !== undefined) {
          clipboardHolder.current = copyStyleFrom({ kind: "connector", connector });
        }
      }
      engine.pluginHost.toolRegistry.setActiveToolId(FORMAT_PAINT_DRAG_TOOL_ID);
    }
  }, [engine, selection, clipboardHolder, hasClipboard, canCopyStyle, isPaintActive]);

  // --- Group/Lock ---
  const runGroup = useCallback(() => {
    const liveSelection = engine.getSelection();
    const command = createGroupSelectionCommand(engine.documentStore, liveSelection);
    executeSelectionToolCommit(engine, tool, liveSelection, command);
  }, [engine, tool]);

  const runUngroup = useCallback(() => {
    const liveSelection = engine.getSelection();
    const command = createUngroupSelectionCommand(engine.documentStore, liveSelection);
    executeSelectionToolCommit(engine, tool, liveSelection, command);
  }, [engine, tool]);

  const runLock = useCallback(() => {
    const liveSelection = engine.getSelection();
    const command = createLockSelectionCommand(engine.documentStore, liveSelection);
    executeSelectionToolCommit(engine, tool, liveSelection, command);
  }, [engine, tool]);

  const runUnlock = useCallback(() => {
    const liveSelection = engine.getSelection();
    const command = createUnlockSelectionCommand(engine.documentStore, liveSelection);
    executeSelectionToolCommit(engine, tool, liveSelection, command);
  }, [engine, tool]);

  const lockHold = useLongPressHold({
    enabled: canLock,
    onCommit: runLock,
    cancelToken,
  });
  const unlockHold = useLongPressHold({
    enabled: canUnlock,
    onCommit: runUnlock,
    cancelToken,
  });

  if (!canGroup && !canUngroup && !canLock && !canUnlock && !canCopyStyle) return null;

  const leafNodes = resolveSelectionLeafNodes(selection, document);
  if (leafNodes.length === 0 && !canCopyStyle) return null;

  return (
    <div
      ref={setPanelEl}
      className="selection-panel"
      role="toolbar"
      aria-label="Selection tools"
      data-testid="selection-panel"
    >
      {/* Format painter — single button, icon changes based on clipboard state */}
      {clipboardHolder !== undefined && (
        <div
          className="selection-panel__controls"
          role="group"
          aria-label="Format painter"
          data-testid="format-painter-controls"
        >
          <button
            type="button"
            className="selection-panel__btn"
            aria-label={hasClipboard ? "Paste style" : "Copy style"}
            data-testid="format-painter-btn"
            disabled={!hasClipboard && !canCopyStyle}
            title={hasClipboard ? "Apply copied style (click or drag)" : "Copy style from selection"}
            onClick={runFormatPainter}
          >
            {hasClipboard ? <PasteStyleIcon /> : <CopyStyleIcon />}
          </button>
        </div>
      )}
      {/* Group/lock controls */}
      {(canGroup || canUngroup || canLock || canUnlock) && (
        <div
          className="selection-panel__controls"
          role="group"
          aria-label="Group and ungroup"
          data-testid="group-tools-controls"
        >
          <button
            type="button"
            className="selection-panel__btn"
            aria-label="Group selection"
            data-testid="group-selection"
            disabled={!canGroup}
            title="Group selection"
            onClick={runGroup}
          >
            <GroupIcon />
          </button>
          <button
            type="button"
            className="selection-panel__btn"
            aria-label="Ungroup selection"
            data-testid="ungroup-selection"
            disabled={!canUngroup}
            title="Ungroup selection"
            onClick={runUngroup}
          >
            <UngroupIcon />
          </button>
          <button
            ref={lockHold.ref}
            type="button"
            className="selection-panel__btn selection-panel__btn--hold"
            aria-label="Lock selection"
            data-testid="lock-selection"
            disabled={!canLock}
            title="Hold ~1s to lock"
            {...lockHold.keyBind}
          >
            <LockIcon />
            <HoldProgressRing progress={lockHold.progress} visible={lockHold.isHolding} />
          </button>
          <button
            ref={unlockHold.ref}
            type="button"
            className="selection-panel__btn selection-panel__btn--hold"
            aria-label="Unlock selection"
            data-testid="unlock-selection"
            disabled={!canUnlock}
            title="Hold ~1s to unlock"
            {...unlockHold.keyBind}
          >
            <UnlockIcon />
            <HoldProgressRing
              progress={unlockHold.progress}
              visible={unlockHold.isHolding}
            />
          </button>
        </div>
      )}
    </div>
  );
}

// --- Icons ---

function CopyStyleIcon() {
  // Upright flat paint brush — dry (no paint) = ready to copy style
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      {/* Handle — narrow curved grip at bottom */}
      <path d="M6.8 16 C6.6 15 6.8 14 7.2 13 L7.2 11.5 L8.8 11.5 L8.8 13 C9.2 14 9.4 15 9.2 16 Z" fill="currentColor" opacity="0.75" />
      {/* Ferrule — wide metal band */}
      <rect x="4.5" y="9.5" width="7" height="2" rx="0.3" fill="currentColor" />
      {/* Bristles — wide block, dry */}
      <rect x="4.5" y="3.5" width="7" height="6" fill="currentColor" opacity="0.45" />
    </svg>
  );
}

function PasteStyleIcon() {
  // Same brush + paint dipped on tips + drips = style loaded, ready to apply
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      {/* Handle — narrow curved grip at bottom */}
      <path d="M6.8 16 C6.6 15 6.8 14 7.2 13 L7.2 11.5 L8.8 11.5 L8.8 13 C9.2 14 9.4 15 9.2 16 Z" fill="currentColor" opacity="0.75" />
      {/* Ferrule — wide metal band */}
      <rect x="4.5" y="9.5" width="7" height="2" rx="0.3" fill="currentColor" />
      {/* Bristles — wide block, lighter */}
      <rect x="4.5" y="3.5" width="7" height="6" fill="currentColor" opacity="0.45" />
      {/* Paint on top — thick drippy edge */}
      <path d="M4.5 3.5 L4.5 2 C5 2.8 5.5 1.5 6.5 2.5 C7 1.2 7.8 2 8.5 1.5 C9.2 2.3 10 1.8 10.5 2.5 C11 1.8 11.5 2.2 11.5 2 L11.5 3.5 Z" fill="currentColor" opacity="0.9" />
      {/* Drip drops falling */}
      <ellipse cx="6" cy="0.8" rx="0.7" ry="0.9" fill="currentColor" opacity="0.7" />
      <ellipse cx="10" cy="1" rx="0.5" ry="0.7" fill="currentColor" opacity="0.6" />
    </svg>
  );
}

function GroupIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true" fill="none">
      {/* Offset member shapes */}
      <rect x="3.5" y="3.5" width="5" height="5" fill="currentColor" opacity="0.28" />
      <rect x="7.5" y="7.5" width="5" height="5" fill="currentColor" opacity="0.28" />
      {/* Single unit selection bounds */}
      <rect
        x="2.25"
        y="2.25"
        width="11.5"
        height="11.5"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <circle cx="2.25" cy="2.25" r="1.35" fill="currentColor" />
      <circle cx="13.75" cy="2.25" r="1.35" fill="currentColor" />
      <circle cx="2.25" cy="13.75" r="1.35" fill="currentColor" />
      <circle cx="13.75" cy="13.75" r="1.35" fill="currentColor" />
    </svg>
  );
}

function UngroupIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true" fill="none">
      {/* Back member + its own selection chrome */}
      <rect x="1.75" y="1.75" width="7" height="7" fill="currentColor" opacity="0.28" />
      <rect
        x="1.75"
        y="1.75"
        width="7"
        height="7"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <circle cx="1.75" cy="1.75" r="1.2" fill="currentColor" />
      <circle cx="8.75" cy="1.75" r="1.2" fill="currentColor" />
      <circle cx="1.75" cy="8.75" r="1.2" fill="currentColor" />
      <circle cx="8.75" cy="8.75" r="1.2" fill="currentColor" />
      {/* Front member + its own selection chrome */}
      <rect x="7.25" y="7.25" width="7" height="7" fill="currentColor" opacity="0.28" />
      <rect
        x="7.25"
        y="7.25"
        width="7"
        height="7"
        stroke="currentColor"
        strokeWidth="1.15"
      />
      <circle cx="7.25" cy="7.25" r="1.2" fill="currentColor" />
      <circle cx="14.25" cy="7.25" r="1.2" fill="currentColor" />
      <circle cx="7.25" cy="14.25" r="1.2" fill="currentColor" />
      <circle cx="14.25" cy="14.25" r="1.2" fill="currentColor" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.5A2.5 2.5 0 0 0 5.5 4v2H5a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4A2.5 2.5 0 0 0 8 1.5zm1.5 4.5h-3V4a1.5 1.5 0 1 1 3 0v2z"
      />
    </svg>
  );
}

function UnlockIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.5A2.5 2.5 0 0 0 5.5 4v.75h1.5V4a1 1 0 1 1 2 0v2H5a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4A2.5 2.5 0 0 0 8 1.5z"
      />
    </svg>
  );
}
