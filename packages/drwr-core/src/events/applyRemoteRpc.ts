/**
 * Engine-owned remote collab apply — document.sync / diagram.notify under Event_Origin remote.
 * Collaboration plugins deliver RPC params here; they must not embed a second Doc_Engine.
 */

import type { ConnectorRecord, DiagramDocument, NodeRecord } from "../types";
import type { DiagramEventMap } from "./eventMap";
import type { SyncEvent } from "./eventBatch";
import { isDocumentMutatingEvent, isSyncEventType, type SyncEventType } from "./syncEventSet";
import { commitBatch } from "./documentStoreAdapter";
import type { EventOrigin } from "./DocumentEventSink";
import type { IDocumentStore } from "../store/DocumentStore";

export type ApplyRemoteRpcResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: string };

export type ApplyRemoteRpcMethod =
  | "document.sync"
  | "diagram.notify";

/** Minimal engine surface required for remote apply (DiagramEngine satisfies this). */
export interface ApplyRemoteRpcTarget {
  withOrigin<T>(origin: EventOrigin, fn: () => T): T;
  readonly documentStore: IDocumentStore;
}

type DiagramNotifyParams = {
  readonly event: string;
  readonly node?: NodeRecord | null;
  readonly connector?: ConnectorRecord | null;
  readonly bus: Record<string, unknown>;
  /** Document-level field values for document:renamed / defaults / colors / groups. */
  readonly document?: Record<string, unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Coerce a field from object-map form (WASM export keyed by ID) to an array.
 * No-op when already an array or missing/null.
 */
export function normalizeToArray(raw: unknown): unknown {
  if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
    return Object.values(raw);
  }
  return raw;
}

/**
 * Normalize a raw document snapshot (e.g. from the server or WASM export) so
 * `nodes`, `connectors`, and `groups` are arrays. Mutates in place for perf.
 * Call at every boundary where an untrusted document enters the client
 * (join snapshot, sticky rejoin, document.sync).
 */
export function normalizeDocumentSnapshot<T extends Record<string, unknown>>(doc: T): T {
  (doc as Record<string, unknown>).nodes = normalizeToArray(doc.nodes) ?? [];
  (doc as Record<string, unknown>).connectors = normalizeToArray(doc.connectors) ?? [];
  if (doc.groups !== undefined) {
    (doc as Record<string, unknown>).groups = normalizeToArray(doc.groups);
  }
  return doc;
}

function parseDocumentSyncParams(
  params: unknown,
): { readonly document: DiagramDocument } | null {
  if (!isRecord(params)) return null;
  if (!isRecord(params.document)) return null;
  const doc = params.document as Record<string, unknown>;

  // WASM Doc_Engine exports nodes/connectors/groups as maps keyed by ID.
  // Normalize to arrays so downstream code (DocumentStore, render, serialize)
  // can safely call .map() without crashing.
  normalizeDocumentSnapshot(doc);

  return { document: doc as unknown as DiagramDocument };
}

function parseNotifyParams(params: unknown): DiagramNotifyParams | null {
  if (!isRecord(params)) return null;
  if (typeof params.event !== "string") return null;
  // Accept any document-mutating event (generic sync set).
  if (!isDocumentMutatingEvent(params.event)) return null;
  if (!isRecord(params.bus)) return null;
  const result: DiagramNotifyParams = {
    event: params.event,
    bus: params.bus as Record<string, unknown>,
    ...(isRecord(params.document) ? { document: params.document as Record<string, unknown> } : {}),
  };
  if ("node" in params) {
    return {
      ...result,
      node: (params.node as NodeRecord | null | undefined) ?? null,
      ...("connector" in params
        ? { connector: (params.connector as ConnectorRecord | null | undefined) ?? null }
        : {}),
    };
  }
  if ("connector" in params) {
    return {
      ...result,
      connector: (params.connector as ConnectorRecord | null | undefined) ?? null,
    };
  }
  return result;
}

function syncEventFromNotifyParams(params: DiagramNotifyParams): SyncEvent {
  const base = {
    type: params.event as SyncEventType,
    bus: params.bus as DiagramEventMap[SyncEventType],
  };
  if (params.node !== undefined && params.connector !== undefined) {
    return { ...base, node: params.node, connector: params.connector } as SyncEvent;
  }
  if (params.node !== undefined) {
    return { ...base, node: params.node } as SyncEvent;
  }
  if (params.connector !== undefined) {
    return { ...base, connector: params.connector } as SyncEvent;
  }
  return base as SyncEvent;
}

/**
 * Apply a document-level event (rename, defaults, colors, groups) directly
 * to the store without going through commitBatch/WASM. These are simple
 * field-replace operations.
 */
function applyDocumentLevelEvent(
  store: IDocumentStore,
  params: DiagramNotifyParams,
): void {
  const event = params.event;
  const docPayload = params.document;

  if (event === "document:renamed") {
    const name = docPayload?.name ?? (params.bus as { name?: string }).name;
    if (typeof name === "string" && name.length > 0) {
      store.updateDocumentName(name);
    }
    return;
  }

  if (event === "document:defaultsChanged") {
    const defaults = docPayload?.defaults ?? (params.bus as { next?: unknown }).next;
    if (isRecord(defaults)) {
      store.updateDefaults(defaults as unknown as Parameters<IDocumentStore["updateDefaults"]>[0]);
    }
    return;
  }

  if (event === "document:customColorsChanged") {
    const colors = docPayload?.customColors ?? (params.bus as { next?: unknown }).next;
    if (Array.isArray(colors)) {
      store.updateCustomColors(colors as readonly string[]);
    }
    return;
  }

  if (event.startsWith("group:")) {
    // Groups are applied via structure patches through commitBatch.
    // Convert to DocumentStructurePatch format.
    const groups = docPayload?.groups;
    if (Array.isArray(groups)) {
      // Full groups array replace (last-writer-wins at array level).
      const doc = store.getDocument();
      store.replaceDocument({
        ...doc,
        groups: groups as unknown as typeof doc.groups,
      } as typeof doc);
    }
    return;
  }
}

function applyDocumentSync(
  engine: ApplyRemoteRpcTarget,
  params: unknown,
): ApplyRemoteRpcResult {
  const parsed = parseDocumentSyncParams(params);
  if (parsed === null) {
    return { ok: false, reason: "Invalid document.sync params" };
  }
  try {
    engine.withOrigin("remote", () => {
      // Content snapshot is authoritative; pan/zoom stay client-local
      // (collab does not sync viewport — keep the open view on refresh/resync).
      const current = engine.documentStore.getDocument();
      const doc = {
        ...parsed.document,
        viewport: current.viewport,
        meta: { ...parsed.document.meta, localSequence: 0 },
      };
      engine.documentStore.replaceDocument(doc);
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "document.sync apply failed",
    };
  }
}

function applyDiagramNotify(
  engine: ApplyRemoteRpcTarget,
  params: unknown,
): ApplyRemoteRpcResult {
  const parsed = parseNotifyParams(params);
  if (parsed === null) {
    return { ok: false, reason: "Invalid diagram.notify params" };
  }
  try {
    engine.withOrigin("remote", () => {
      // Document-level events (rename, defaults, colors, groups) are applied
      // directly to the store without WASM.
      if (!isSyncEventType(parsed.event)) {
        applyDocumentLevelEvent(engine.documentStore, parsed);
        return;
      }
      // Node/connector events go through commitBatch → WASM.
      commitBatch(engine.documentStore, {
        patches: [syncEventFromNotifyParams(parsed)],
      });
    });
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : "diagram.notify apply failed",
    };
  }
}

/**
 * Apply a collab gateway RPC under remote origin (no sink echo).
 * Owned by Diagram_Engine so Feature_Artifacts reuse the shell Doc_Engine WASM.
 */
export function applyRemoteRpc(
  engine: ApplyRemoteRpcTarget,
  method: ApplyRemoteRpcMethod,
  params: unknown,
): ApplyRemoteRpcResult {
  if (method === "document.sync") return applyDocumentSync(engine, params);
  return applyDiagramNotify(engine, params);
}

export { syncEventFromNotifyParams };
