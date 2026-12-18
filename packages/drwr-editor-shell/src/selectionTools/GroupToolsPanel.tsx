/**
 * FloatingPanel Tool_Library_Component for group-tools (Selection_As_Unit).
 * Mounted in the top-locked Floating_Panel_Host dock beside align/distribute.
 * Lock/Unlock use long-press (~1s) with a circular progress ring.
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
} from "@drwr/core";
import type { SelectionToolUiProps } from "@drwr/react";

import { executeSelectionToolCommit } from "../analytics";
import { useIsolateFromDiagramHost } from "../components/useIsolateFromDiagramHost";
import { HoldProgressRing } from "./HoldProgressRing";
import { useLongPressHold } from "./useLongPressHold";
import "./GroupToolsPanel.css";

function selectionCancelToken(selection: SelectionToolUiProps["selection"]): string {
  return [
    selection.nodeIds.join(","),
    selection.connectorIds.join(","),
    selection.groupIds.join(","),
  ].join("|");
}

/**
 * Group/Ungroup/Lock/Unlock floating toolbar. Host applicability is
 * minSelectedCount ≥ 1 + category union; hides when no control applies.
 */
export function GroupToolsPanel({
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

  if (!canGroup && !canUngroup && !canLock && !canUnlock) return null;

  const leafNodes = resolveSelectionLeafNodes(selection, document);
  if (leafNodes.length === 0) return null;

  return (
    <div
      ref={setPanelEl}
      className="group-tools-panel"
      role="toolbar"
      aria-label="Group tools"
      data-testid="group-tools-panel"
    >
      <div
        className="group-tools-panel__controls"
        role="group"
        aria-label="Group and ungroup"
        data-testid="group-tools-controls"
      >
        <button
          type="button"
          className="group-tools-panel__btn"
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
          className="group-tools-panel__btn"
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
          className="group-tools-panel__btn group-tools-panel__btn--hold"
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
          className="group-tools-panel__btn group-tools-panel__btn--hold"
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
    </div>
  );
}

function GroupIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none">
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
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none">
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
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.5A2.5 2.5 0 0 0 5.5 4v2H5a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4A2.5 2.5 0 0 0 8 1.5zm1.5 4.5h-3V4a1.5 1.5 0 1 1 3 0v2z"
      />
    </svg>
  );
}

function UnlockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 1.5A2.5 2.5 0 0 0 5.5 4v.75h1.5V4a1 1 0 1 1 2 0v2H5a1 1 0 0 0-1 1v5.5a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-.5V4A2.5 2.5 0 0 0 8 1.5z"
      />
    </svg>
  );
}
