/**
 * Dialog to name a new custom template palette group.
 */

import { useEffect, useId, useRef, useState } from "react";

import "./NewCustomGroupDialog.css";

export interface NewCustomGroupDialogProps {
  readonly existingNames: readonly string[];
  readonly onConfirm: (name: string) => void;
  readonly onCancel: () => void;
}

export function NewCustomGroupDialog({
  existingNames,
  onConfirm,
  onCancel,
}: NewCustomGroupDialogProps): React.ReactElement {
  const titleId = useId();
  const inputId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0;

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    dialogRef.current?.querySelector<HTMLElement>("input")?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onCancel]);

  function handleSubmit(event: React.FormEvent): void {
    event.preventDefault();
    if (!canSubmit) return;
    if (existingNames.includes(trimmed)) {
      setError(`A group named "${trimmed}" already exists`);
      return;
    }
    onConfirm(trimmed);
  }

  return (
    <div className="new-custom-group-dialog__backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="new-custom-group-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="new-custom-group-dialog__title">
          New custom group
        </h2>
        <form onSubmit={handleSubmit}>
          <label className="new-custom-group-dialog__label" htmlFor={inputId}>
            Group name
          </label>
          <input
            id={inputId}
            className="new-custom-group-dialog__input"
            type="text"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            autoComplete="off"
          />
          {error !== null ? (
            <p className="new-custom-group-dialog__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="new-custom-group-dialog__actions">
            <button type="button" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" disabled={!canSubmit}>
              Create
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
