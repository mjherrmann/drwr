/**
 * Top-bar diagram library search (debounced, capped results).
 * Sits at the start of the diagram column in the header (shapes/diagram edge).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";

import type { DocumentId } from "@drwr/core";
import { useDiagramEngine } from "@drwr/react";

import { useOpenDocumentSet } from "../bootstrap/OpenDocumentSetProvider";
import { writeLastDocumentId } from "../bootstrap/lastDocumentPointer";
import { pluginHooks } from "../features/pluginHookRegistry";
import { DiagramLibraryDialog } from "./DiagramLibraryDialog";
import {
  SEARCH_RESULT_CAP,
  filterDiagramSearchResults,
} from "./filterDiagramSearchResults";
import { useMergedOwnerLibrary } from "./useMergedOwnerLibrary";
import "./DiagramSearch.css";

export const SEARCH_DEBOUNCE_MS = 250;

function LibraryIcon(): React.ReactElement {
  return (
    <svg
      className="diagram-search__browse-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      {/* Open book — clearer “library / browse all” affordance than spine bars. */}
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M8 3.5C6.5 2.75 5 2.5 3.25 2.5v9c1.75 0 3.25.25 4.75 1M8 3.5c1.5-.75 3-1 4.75-1v9c-1.75 0-3.25.25-4.75 1"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        d="M8 3.5v9"
      />
    </svg>
  );
}

function SearchIcon(): React.ReactElement {
  return (
    <svg
      className="diagram-search__field-icon"
      viewBox="0 0 16 16"
      width="16"
      height="16"
      aria-hidden="true"
      focusable="false"
    >
      <circle
        cx="7"
        cy="7"
        r="4.25"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        d="m10.25 10.25 3 3"
      />
    </svg>
  );
}

export function DiagramSearch(): React.ReactElement {
  const engine = useDiagramEngine();
  const { documents, refresh, refreshing } = useMergedOwnerLibrary();
  const { openDocument } = useOpenDocumentSet();
  const inputId = useId();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length === 0) {
      setDebouncedQuery(null);
      setListOpen(false);
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedQuery(trimmed);
      setListOpen(true);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      setListOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    return () => document.removeEventListener("pointerdown", handlePointerDown, true);
  }, []);

  const results =
    debouncedQuery !== null && listOpen
      ? filterDiagramSearchResults(documents, debouncedQuery, { limit: SEARCH_RESULT_CAP })
      : null;

  const selectResult = useCallback(
    async (id: DocumentId): Promise<void> => {
      try {
        await pluginHooks.ensureRemoteOwnerDiagram(String(id));
        openDocument(id);
        await engine.flushAutosave();
        await engine.loadDocument(id);
        writeLastDocumentId(id);
        await pluginHooks.onDocumentActivated();
        setQuery("");
        setDebouncedQuery(null);
        setListOpen(false);
      } catch (error: unknown) {
        const message =
          error instanceof Error && error.message.length > 0
            ? error.message
            : "Could not open diagram";
        pluginHooks.showToast(message);
      }
    },
    [engine, openDocument],
  );

  return (
    <>
      <div ref={rootRef} className="diagram-search">
        <label className="diagram-search__label" htmlFor={inputId}>
          Search diagrams
        </label>
        <div className="diagram-search__field">
          <SearchIcon />
          <input
            id={inputId}
            className="diagram-search__input"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={results !== null}
            aria-controls={listId}
            placeholder="Search diagrams…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setListOpen(false);
                if (query.length === 0) {
                  (event.target as HTMLInputElement).blur();
                }
              }
            }}
          />
        </div>
        <button
          type="button"
          className="diagram-search__browse"
          title="Browse all diagrams"
          aria-label="Browse all diagrams"
          onClick={() => {
            setListOpen(false);
            void (async () => {
              await refresh();
              setLibraryOpen(true);
            })();
          }}
          disabled={refreshing}
          aria-busy={refreshing}
        >
          <LibraryIcon />
        </button>
        {results !== null ? (
          <ul
            id={listId}
            className="diagram-search__results"
            role="listbox"
            aria-label="Diagram search results"
          >
            {results.length === 0 ? (
              <li className="diagram-search__empty" role="option" aria-disabled="true">
                No matching diagrams
              </li>
            ) : (
              results.map((doc) => (
                <li key={String(doc.id)} role="presentation">
                  <button
                    type="button"
                    className="diagram-search__result"
                    role="option"
                    onClick={() => void selectResult(doc.id)}
                  >
                    <span className="diagram-search__result-name">{doc.name}</span>
                    {doc.description !== undefined ? (
                      <span className="diagram-search__result-desc">{doc.description}</span>
                    ) : null}
                  </button>
                </li>
              ))
            )}
            <li role="presentation" className="diagram-search__browse-all">
              <button
                type="button"
                className="diagram-search__browse-all-btn"
                onClick={() => {
                  setListOpen(false);
                  void (async () => {
                    await refresh();
                    setLibraryOpen(true);
                  })();
                }}
                disabled={refreshing}
              >
                Browse all diagrams…
              </button>
            </li>
          </ul>
        ) : null}
      </div>
      {libraryOpen ? (
        <DiagramLibraryDialog
          documents={documents}
          refreshing={refreshing}
          onRefresh={() => void refresh()}
          onClose={() => setLibraryOpen(false)}
        />
      ) : null}
    </>
  );
}
