/**
 * Props passed by shell UI slot hosts to registered contributions.
 */

import type { DiagramEngine, DocumentId } from "@drwr/core";

export interface UiHostProps {
  readonly engine: DiagramEngine;
  /** Optional toast bridge — feature UI must not import shell ToastProvider. */
  readonly showToast?: (message: string) => void;
  /** Add a library document to the open tab set (e.g. after guest join). */
  readonly openDocument?: (id: DocumentId) => void;
}
