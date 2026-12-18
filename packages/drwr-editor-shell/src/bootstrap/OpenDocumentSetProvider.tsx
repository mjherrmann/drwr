/**
 * React context for the Open_Document_Set (which library docs appear as tabs).
 */

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import type { DocumentId } from "@drwr/core";

import {
  dedupeDocumentIds,
  readOpenDocumentIds,
  writeOpenDocumentIds,
} from "./openDocumentSet";

export type OpenDocumentSetApi = {
  readonly openIds: readonly DocumentId[];
  openDocument(id: DocumentId): void;
  closeDocument(id: DocumentId): void;
  setOpenIds(ids: readonly DocumentId[]): void;
};

const OpenDocumentSetContext = createContext<OpenDocumentSetApi | null>(null);

export interface OpenDocumentSetProviderProps {
  readonly children: ReactNode;
  readonly initialIds?: readonly DocumentId[];
}

export function OpenDocumentSetProvider({
  children,
  initialIds,
}: OpenDocumentSetProviderProps): React.ReactElement {
  const [openIds, setOpenIdsState] = useState<readonly DocumentId[]>(
    () => dedupeDocumentIds(initialIds ?? readOpenDocumentIds()),
  );

  const setOpenIds = useCallback((ids: readonly DocumentId[]): void => {
    const unique = dedupeDocumentIds(ids);
    setOpenIdsState(unique);
    writeOpenDocumentIds(unique);
  }, []);

  const openDocument = useCallback((id: DocumentId): void => {
    setOpenIdsState((current) => {
      if (current.includes(id)) return current;
      const next = dedupeDocumentIds([...current, id]);
      writeOpenDocumentIds(next);
      return next;
    });
  }, []);

  const closeDocument = useCallback((id: DocumentId): void => {
    setOpenIdsState((current) => {
      if (!current.includes(id)) return current;
      const next = current.filter((entry) => entry !== id);
      writeOpenDocumentIds(next);
      return next;
    });
  }, []);

  const value = useMemo(
    (): OpenDocumentSetApi => ({
      openIds,
      openDocument,
      closeDocument,
      setOpenIds,
    }),
    [openIds, openDocument, closeDocument, setOpenIds],
  );

  return (
    <OpenDocumentSetContext.Provider value={value}>{children}</OpenDocumentSetContext.Provider>
  );
}

export function useOpenDocumentSet(): OpenDocumentSetApi {
  const ctx = useContext(OpenDocumentSetContext);
  if (ctx === null) {
    throw new Error("useOpenDocumentSet must be used within OpenDocumentSetProvider");
  }
  return ctx;
}
