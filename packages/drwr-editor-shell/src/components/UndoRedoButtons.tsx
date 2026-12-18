import { useDiagramEngine, useHistoryState } from "@drwr/react";

import { buildButtonA11y, buildButtonTooltip } from "../shortcuts/buttonShortcut";
import "./UndoRedoButtons.css";

function UndoIcon(): React.ReactElement {
  return (
    <svg
      className="undo-redo-controls__icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M3.5 6.5H10a3.5 3.5 0 1 1 0 7H8.5M3.5 6.5 6 4M3.5 6.5 6 9"
      />
    </svg>
  );
}

function RedoIcon(): React.ReactElement {
  return (
    <svg
      className="undo-redo-controls__icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M12.5 6.5H6a3.5 3.5 0 1 0 0 7h1.5M12.5 6.5 10 4M12.5 6.5 10 9"
      />
    </svg>
  );
}

/**
 * Undo/redo icon controls for the TopBar meta cluster (beside zoom).
 * Disabled states track History_State via {@link useHistoryState}.
 */
export function UndoRedoButtons() {
  const engine = useDiagramEngine();
  const { canUndo, canRedo } = useHistoryState();

  return (
    <div className="undo-redo-controls" role="group" aria-label="Undo and redo">
      <button
        type="button"
        title={buildButtonTooltip("Undo", "undo")}
        {...buildButtonA11y("Undo", "undo")}
        disabled={!canUndo}
        onClick={() => engine.undo()}
      >
        <UndoIcon />
      </button>
      <button
        type="button"
        title={buildButtonTooltip("Redo", "redo")}
        {...buildButtonA11y("Redo", "redo")}
        disabled={!canRedo}
        onClick={() => engine.redo()}
      >
        <RedoIcon />
      </button>
    </div>
  );
}
