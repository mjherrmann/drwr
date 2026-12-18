/**
 * Modal browser for the full diagram library (discover without knowing the name).
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import type { DocumentId, DocumentMeta } from "@drwr/core";
import { useDiagramEngine, useDocumentMeta } from "@drwr/react";

import { useOpenDocumentSet } from "../bootstrap/OpenDocumentSetProvider";
import { writeLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { pluginHooks } from "../features/pluginHookRegistry";
import { browseDiagramLibrary } from "./browseDiagramLibrary";
import "./DiagramLibraryDialog.css";

export interface DiagramLibraryDialogProps {
  readonly documents: readonly DocumentMeta[];
  readonly refreshing?: boolean;
  readonly onRefresh?: () => void;
  readonly onClose: () => void;
}

export function DiagramLibraryDialog({
  documents,
  refreshing = false,
  onRefresh,
  onClose,
}: DiagramLibraryDialogProps): React.ReactElement {
  const engine = useDiagramEngine();
  const active = useDocumentMeta();
  const { openIds, openDocument } = useOpenDocumentSet();
  const titleId = useId();
  const filterId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  const listed = useMemo(
    () => browseDiagramLibrary(documents, query),
    [documents, query],
  );

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    dialogRef.current?.querySelector<HTMLElement>("input")?.focus();

    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      if (previouslyFocused instanceof HTMLElement) {
        previouslyFocused.focus();
      }
    };
  }, [onClose]);

  const openOne = useCallback(
    async (id: DocumentId): Promise<void> => {
      setOpenError(null);
      setOpeningId(String(id));
      try {
        await pluginHooks.ensureRemoteOwnerDiagram(String(id));
        openDocument(id);
        if (id !== active.id) {
          await engine.flushAutosave();
          await engine.loadDocument(id);
          writeLastDocumentId(id);
          await pluginHooks.onDocumentActivated();
        }
        onClose();
      } catch (error: unknown) {
        const message =
          error instanceof Error && error.message.length > 0
            ? error.message
            : "Could not open diagram";
        setOpenError(message);
        pluginHooks.showToast(message);
      } finally {
        setOpeningId(null);
      }
    },
    [active.id, engine, onClose, openDocument],
  );

  return (
    <div className="diagram-library-dialog__backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="diagram-library-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="diagram-library-dialog__header">
          <h2 id={titleId} className="diagram-library-dialog__title">
            Diagram library
          </h2>
          <div className="diagram-library-dialog__header-actions">
            {onRefresh !== undefined ? (
              <button
                type="button"
                className="diagram-library-dialog__refresh"
                aria-label="Refresh library from server"
                title="Refresh from server"
                disabled={refreshing || openingId !== null}
                onClick={onRefresh}
              >
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            ) : null}
            <button
              type="button"
              className="diagram-library-dialog__close"
              aria-label="Close library"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </header>
        <label className="diagram-library-dialog__filter-label" htmlFor={filterId}>
          Filter library
        </label>
        <input
          id={filterId}
          className="diagram-library-dialog__filter"
          type="search"
          placeholder="Filter by name, description, or tags…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <p className="diagram-library-dialog__count" aria-live="polite">
          {refreshing
            ? "Refreshing from server…"
            : listed.length === documents.length
              ? `${documents.length} diagram${documents.length === 1 ? "" : "s"}`
              : `${listed.length} of ${documents.length} diagrams`}
        </p>
        {openError !== null ? (
          <p className="diagram-library-dialog__error" role="alert">
            {openError}
          </p>
        ) : null}
        {openingId !== null ? (
          <p className="diagram-library-dialog__loading" aria-live="polite">
            Opening…
          </p>
        ) : null}
        <ul className="diagram-library-dialog__list" aria-label="All diagrams">
          {listed.length === 0 ? (
            <li className="diagram-library-dialog__empty">No matching diagrams</li>
          ) : (
            listed.map((doc) => (
              <LibraryRow
                key={String(doc.id)}
                doc={doc}
                isActive={doc.id === active.id}
                isOpen={openIds.includes(doc.id)}
                disabled={openingId !== null}
                onOpen={() => void openOne(doc.id)}
              />
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

function LibraryRow({
  doc,
  isActive,
  isOpen,
  disabled,
  onOpen,
}: {
  readonly doc: DocumentMeta;
  readonly isActive: boolean;
  readonly isOpen: boolean;
  readonly disabled: boolean;
  readonly onOpen: () => void;
}): React.ReactElement {
  const className = [
    "diagram-library-dialog__row",
    isActive ? "diagram-library-dialog__row--active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <li>
      <button
        type="button"
        className={className}
        disabled={disabled}
        onClick={onOpen}
      >
        <span className="diagram-library-dialog__row-name">{doc.name}</span>
        {doc.description !== undefined && doc.description.length > 0 ? (
          <span className="diagram-library-dialog__row-desc">{doc.description}</span>
        ) : null}
        {doc.tags !== undefined && doc.tags.length > 0 ? (
          <span className="diagram-library-dialog__row-tags">{doc.tags.join(" · ")}</span>
        ) : null}
        <span className="diagram-library-dialog__row-meta">
          {isActive ? "Active" : isOpen ? "Open" : "Closed"}
        </span>
      </button>
    </li>
  );
}
