/**
 * Undoable code-block payload update (adapter-owned payload).
 */

import {
  BaseCommand,
  eventBatch,
  nodeStyled,
  type DiagramDocument,
  type EventBatch,
  type IDocumentStore,
  type NodeId,
  type NodeRecord,
} from "@drwr/core";

import {
  getCodeBlockPayload,
  setCodeBlockPayload,
  type CodeBlockPayload,
} from "../shapes/codeBlock";

function requireNodeRecord(store: IDocumentStore, nodeId: NodeId, context: string): NodeRecord {
  const node = store.getDocument().nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function requireNodeInDoc(doc: DiagramDocument, nodeId: NodeId, context: string): NodeRecord {
  const node = doc.nodes.find((n) => n.id === nodeId);
  if (node === undefined) {
    throw new Error(`${context} failed: node '${String(nodeId)}' was not found in the document`);
  }
  return node;
}

function payloadsEqual(a: CodeBlockPayload, b: CodeBlockPayload): boolean {
  return (
    a.content === b.content &&
    a.language === b.language &&
    a.fontSize === b.fontSize &&
    a.showLineNumbers === b.showLineNumbers
  );
}

export class SetCodeBlockContentCommand extends BaseCommand<"styleNode"> {
  readonly kind = "styleNode" as const;

  constructor(
    readonly nodeId: NodeId,
    readonly previous: CodeBlockPayload,
    readonly next: CodeBlockPayload,
    readonly label = "Set code block content",
  ) {
    super();
  }

  reduce(doc: DiagramDocument): EventBatch {
    const node = requireNodeInDoc(doc, this.nodeId, "SetCodeBlockContentCommand.reduce");
    const payload = this.next;
    const data: Record<string, unknown> = { content: payload.content };
    if (payload.language !== undefined) data.language = payload.language;
    if (payload.fontSize !== undefined) data.fontSize = payload.fontSize;
    if (payload.showLineNumbers !== undefined) data.showLineNumbers = payload.showLineNumbers;
    return eventBatch([nodeStyled({ ...node, style: { ...node.style }, data })]);
  }

  syncAdapterEffects(phase: "forward" | "inverse"): void {
    setCodeBlockPayload(String(this.nodeId), phase === "forward" ? this.next : this.previous);
  }

  isNoOp(): boolean {
    return payloadsEqual(this.previous, this.next);
  }
}

/** Replace the full code-block payload (content + formatting options). */
export function createSetCodeBlockPayloadCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  next: CodeBlockPayload,
  label = "Set code block",
): SetCodeBlockContentCommand {
  requireNodeRecord(store, nodeId, "createSetCodeBlockPayloadCommand");
  const previous = getCodeBlockPayload(String(nodeId));
  return new SetCodeBlockContentCommand(nodeId, previous, next, label);
}

/**
 * Update content while preserving formatting fields. When `language` is provided,
 * it replaces the previous language tag.
 */
export function createSetCodeBlockContentCommand(
  store: IDocumentStore,
  nodeId: NodeId,
  content: string,
  language?: string,
): SetCodeBlockContentCommand {
  requireNodeRecord(store, nodeId, "createSetCodeBlockContentCommand");
  const previous = getCodeBlockPayload(String(nodeId));
  const next: CodeBlockPayload = {
    ...previous,
    content,
    ...(language !== undefined ? { language } : {}),
  };
  return createSetCodeBlockPayloadCommand(store, nodeId, next, "Set code block content");
}
