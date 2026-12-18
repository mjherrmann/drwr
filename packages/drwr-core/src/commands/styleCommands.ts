/**
 * Style, z-order, and label commands.
 *
 * Style commands merge a partial patch into the current style via `reduce`;
 * z-index stores a previous/new pair; labels target a node or connector
 * (node empty text uses `{ text: "" }`; connector removal uses `undefined`).
 */

import { BaseCommand } from "../history";
import { effectiveHorizontalAlign, effectiveVerticalAlign } from "../render";
import { isLeafInsideLockedUnit } from "../selection/lockGates";
import { DEFAULT_NODE_LABEL, type IDocumentStore } from "../store";
import type {
  ConnectorId,
  ConnectorRecord,
  ConnectorStyle,
  DiagramDocument,
  DiagramLabel,
  NodeId,
  ShapeStyle,
} from "../types";
import type { LabelTarget } from "../history";
import type { EventBatch } from "../events/eventBatch";
import {
  connectorStyled,
  connectorZChanged,
  eventBatch,
  nodeStyled,
  nodeZChanged,
} from "../events/eventPatches";
import { requireConnectorInDoc, requireNodeInDoc } from "./access";

/** Deep equality on text, colour, opacity, font size/family, effective alignment, and offset. */
export function labelsEqual(
  a: DiagramLabel | undefined,
  b: DiagramLabel | undefined,
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  return (
    a.text === b.text &&
    effectiveHorizontalAlign(a) === effectiveHorizontalAlign(b) &&
    effectiveVerticalAlign(a) === effectiveVerticalAlign(b) &&
    (a.fontSize ?? 0) === (b.fontSize ?? 0) &&
    (a.fontFamily ?? "") === (b.fontFamily ?? "") &&
    (a.fontWeight ?? 0) === (b.fontWeight ?? 0) &&
    (a.verticalAdjust ?? 0) === (b.verticalAdjust ?? 0) &&
    (a.color ?? "") === (b.color ?? "") &&
    (a.opacity ?? 1) === (b.opacity ?? 1) &&
    (a.offset?.x ?? 0) === (b.offset?.x ?? 0) &&
    (a.offset?.y ?? 0) === (b.offset?.y ?? 0)
  );
}

export class UpdateNodeStyleCommand extends BaseCommand<"styleNode"> {
  readonly kind = "styleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly patch: Partial<ShapeStyle>,
    readonly previousStyle: ShapeStyle,
    readonly label = "Update style",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    if (isLeafInsideLockedUnit(doc, { kind: "node", id: this.nodeId })) {
      return eventBatch([]);
    }
    const node = requireNodeInDoc(doc, this.nodeId, "UpdateNodeStyleCommand.reduce");
    return eventBatch([
      nodeStyled({ ...node, style: { ...node.style, ...this.patch } }),
    ]);
  }

  isNoOp(store: IDocumentStore): boolean {
    return isLeafInsideLockedUnit(store.getDocument(), { kind: "node", id: this.nodeId });
  }
}

export class UpdateConnectorStyleCommand extends BaseCommand<"styleConnector"> {
  readonly kind = "styleConnector" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly patch: Partial<ConnectorStyle>,
    readonly previousStyle: ConnectorStyle,
    readonly label = "Update style",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    if (isLeafInsideLockedUnit(doc, { kind: "connector", id: this.connectorId })) {
      return eventBatch([]);
    }
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "UpdateConnectorStyleCommand.reduce",
    );
    return eventBatch([
      connectorStyled({ ...connector, style: { ...connector.style, ...this.patch } }),
    ]);
  }

  isNoOp(store: IDocumentStore): boolean {
    return isLeafInsideLockedUnit(store.getDocument(), {
      kind: "connector",
      id: this.connectorId,
    });
  }
}

export class UpdateNodeZIndexCommand extends BaseCommand<"zIndexNode"> {
  readonly kind = "zIndexNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previousZIndex: number,
    readonly newZIndex: number,
    readonly label = "Change order",
  ) {
    super();
  }

  reduce(_doc: DiagramDocument): EventBatch {
    return eventBatch([nodeZChanged(this.nodeId, this.previousZIndex, this.newZIndex)]);
  }

  isNoOp(): boolean {
    return this.previousZIndex === this.newZIndex;
  }
}

export class UpdateConnectorZIndexCommand extends BaseCommand<"zIndexConnector"> {
  readonly kind = "zIndexConnector" as const;

  constructor(
    readonly connectorId: ConnectorId,
    readonly previousZIndex: number,
    readonly newZIndex: number,
    readonly label = "Change order",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const connector = requireConnectorInDoc(
      doc,
      this.connectorId,
      "UpdateConnectorZIndexCommand.reduce",
    );
    return eventBatch([
      connectorZChanged(
        { ...connector, zIndex: this.newZIndex },
        this.previousZIndex,
        this.newZIndex,
      ),
    ]);
  }

  isNoOp(): boolean {
    return this.previousZIndex === this.newZIndex;
  }
}

export class SetLabelCommand extends BaseCommand<"setLabel"> {
  readonly kind = "setLabel" as const;

  constructor(
    readonly target: LabelTarget,
    readonly previousLabel: DiagramLabel | undefined,
    readonly newLabel: DiagramLabel | undefined,
    readonly label = "Edit label",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    if (this.isLockedDoc(doc)) return eventBatch([]);
    if (this.target.kind === "node") {
      const node = requireNodeInDoc(doc, this.target.id, "SetLabelCommand.reduce");
      return eventBatch([
        nodeStyled({
          ...node,
          label: this.newLabel ?? DEFAULT_NODE_LABEL,
        }),
      ]);
    }
    const connector = requireConnectorInDoc(
      doc,
      this.target.id,
      "SetLabelCommand.reduce",
    );
    const next = { ...connector, label: this.newLabel } as ConnectorRecord;
    return eventBatch([connectorStyled(next)]);
  }

  isNoOp(store?: IDocumentStore): boolean {
    if (store !== undefined && this.isLocked(store)) return true;
    return labelsEqual(this.previousLabel, this.newLabel);
  }

  private isLocked(store: IDocumentStore): boolean {
    return this.isLockedDoc(store.getDocument());
  }

  private isLockedDoc(doc: DiagramDocument): boolean {
    if (this.target.kind === "node") {
      return isLeafInsideLockedUnit(doc, {
        kind: "node",
        id: this.target.id,
      });
    }
    return isLeafInsideLockedUnit(doc, {
      kind: "connector",
      id: this.target.id,
    });
  }

}
