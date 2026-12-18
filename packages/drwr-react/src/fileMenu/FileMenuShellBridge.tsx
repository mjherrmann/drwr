/**
 * Bridges shell capabilities into File menu plugin UI (download, import, analytics).
 */

import { createContext, useContext, type ReactNode } from "react";

import type { DocumentId } from "@drwr/core";

export interface FileMenuShellBridge {
  readonly documentName: string;
  readonly activeOverlayId: string | null;
  readonly closeOverlay: () => void;
  readonly downloadFile: (data: Blob | string, filename: string, mimeType?: string) => void;
  readonly buildExportFilename: (documentName: string, extension: string) => string;
  readonly trackEvent?: (name: string, params?: Record<string, string | number | boolean | undefined>) => void;
  readonly importDocumentJson: (text: string) => Promise<void>;
  readonly openDocument: (id: DocumentId) => void;
  readonly writeLastDocumentId: (id: DocumentId) => void;
  readonly onDocumentActivated: () => Promise<void>;
}

const FileMenuShellBridgeContext = createContext<FileMenuShellBridge | null>(null);

export function FileMenuShellBridgeProvider({
  value,
  children,
}: {
  readonly value: FileMenuShellBridge;
  readonly children: ReactNode;
}): React.ReactElement {
  return (
    <FileMenuShellBridgeContext.Provider value={value}>
      {children}
    </FileMenuShellBridgeContext.Provider>
  );
}

export function useFileMenuShellBridge(): FileMenuShellBridge {
  const value = useContext(FileMenuShellBridgeContext);
  if (value === null) {
    throw new Error("useFileMenuShellBridge must be used within FileMenuShellBridgeProvider");
  }
  return value;
}