/**
 * Document-level commands (defaults, metadata).
 */

import type { EventBatch } from "../events/eventBatch";
import {
  documentCustomColorsChanged,
  documentDefaultsChanged,
  eventBatch,
} from "../events/eventPatches";
import { BaseCommand } from "../history";
import { clampDiagramDefaults } from "../render";
import type { IDocumentStore } from "../store";
import {
  effectiveDiagramDefaults,
  effectiveDocumentCustomColors,
  normalizeDocumentCustomColors,
  type DiagramDefaults,
  type DiagramDocument,
} from "../types";

export class UpdateDocumentDefaultsCommand extends BaseCommand<"updateDocumentDefaults"> {
  readonly kind = "updateDocumentDefaults" as const;

  constructor(
    readonly previous: DiagramDefaults,
    readonly next: DiagramDefaults,
    readonly label = "Update diagram defaults",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([documentDefaultsChanged(this.next)]);
  }

  isNoOp(): boolean {
    return (
      this.previous.fill === this.next.fill &&
      this.previous.stroke === this.next.stroke &&
      this.previous.strokeWidth === this.next.strokeWidth &&
      this.previous.labelFontSize === this.next.labelFontSize &&
      this.previous.labelFontFamily === this.next.labelFontFamily &&
      this.previous.labelFontWeight === this.next.labelFontWeight &&
      this.previous.labelColor === this.next.labelColor &&
      (this.previous.connectorCrossing ?? "none") ===
        (this.next.connectorCrossing ?? "none")
    );
  }
}

export function createUpdateDocumentDefaultsCommand(
  store: IDocumentStore,
  patch: Partial<DiagramDefaults>,
): UpdateDocumentDefaultsCommand {
  const current = effectiveDiagramDefaults(store.getDocument());
  const next = clampDiagramDefaults({ ...current, ...patch });
  return new UpdateDocumentDefaultsCommand(current, next);
}

export class UpdateDocumentCustomColorsCommand extends BaseCommand<"updateDocumentCustomColors"> {
  readonly kind = "updateDocumentCustomColors" as const;

  constructor(
    readonly previous: readonly string[],
    readonly next: readonly string[],
    readonly label = "Update diagram custom colours",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([documentCustomColorsChanged(this.next)]);
  }

  isNoOp(): boolean {
    if (this.previous.length !== this.next.length) return false;
    return this.previous.every((color, index) => color === this.next[index]);
  }
}

export function createUpdateDocumentCustomColorsCommand(
  store: IDocumentStore,
  customColors: readonly string[],
): UpdateDocumentCustomColorsCommand {
  const previous = effectiveDocumentCustomColors(store.getDocument());
  const next = normalizeDocumentCustomColors(customColors);
  return new UpdateDocumentCustomColorsCommand(previous, next);
}
