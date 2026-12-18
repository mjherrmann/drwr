/**
 * Dialog to edit a diagram's description and tags.
 */

import { useEffect, useId, useRef, useState } from "react";

import type { DocumentId } from "@drwr/core";

import "./DiagramMetadataDialog.css";

export interface DiagramMetadataDialogProps {
  readonly documentId: DocumentId;
  readonly documentName: string;
  readonly initialDescription: string;
  readonly initialTags: readonly string[];
  readonly onSave: (values: {
    readonly description: string;
    readonly tags: readonly string[];
  }) => void | Promise<void>;
  readonly onCancel: () => void;
}

export function DiagramMetadataDialog({
  documentId: _documentId,
  documentName,
  initialDescription,
  initialTags,
  onSave,
  onCancel,
}: DiagramMetadataDialogProps): React.ReactElement {
  const titleId = useId();
  const descriptionId = useId();
  const tagsId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [description, setDescription] = useState(initialDescription);
  const [tagsText, setTagsText] = useState(initialTags.join(", "));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    dialogRef.current?.querySelector<HTMLElement>("textarea")?.focus();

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

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    const tags = tagsText
      .split(",")
      .map((tag) => tag.trim())
      .filter((tag) => tag.length > 0);
    setSaving(true);
    setError(null);
    try {
      await onSave({ description, tags });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      setSaving(false);
    }
  }

  return (
    <div className="diagram-metadata-dialog__backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="diagram-metadata-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <h2 id={titleId} className="diagram-metadata-dialog__title">
          Edit description & tags
        </h2>
        <p className="diagram-metadata-dialog__subtitle">{documentName}</p>
        <form onSubmit={(event) => void handleSubmit(event)}>
          <label className="diagram-metadata-dialog__label" htmlFor={descriptionId}>
            Description
          </label>
          <textarea
            id={descriptionId}
            className="diagram-metadata-dialog__textarea"
            value={description}
            rows={3}
            onChange={(event) => setDescription(event.target.value)}
          />
          <label className="diagram-metadata-dialog__label" htmlFor={tagsId}>
            Tags (comma-separated)
          </label>
          <input
            id={tagsId}
            className="diagram-metadata-dialog__input"
            value={tagsText}
            onChange={(event) => setTagsText(event.target.value)}
          />
          {error !== null ? (
            <p className="diagram-metadata-dialog__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="diagram-metadata-dialog__actions">
            <button type="button" onClick={onCancel} disabled={saving}>
              Cancel
            </button>
            <button type="submit" disabled={saving}>
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
