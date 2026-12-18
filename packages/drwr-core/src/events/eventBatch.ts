/**
 * Event_Batch / Event_Patch types for the pure Event_Processor.
 *
 * SyncEvent mirrors Sync_Event_Set + notify enrichment. DocumentStructurePatch
 * covers local-only group/defaults/customColors edits (not in SYNC_EVENT_SET).
 */

import type {
  ConnectorRecord,
  DiagramDefaults,
  GroupId,
  NodeRecord,
  SelectionGroupRecord,
} from "../types";
import type { DiagramEventMap } from "./eventMap";
import { isSyncEventType, type SyncEventType } from "./syncEventSet";

/** One Sync_Event_Set patch; payload aligned with DiagramEventMap + notify enrichment. */
export type SyncEvent = {
  [K in SyncEventType]: {
    readonly type: K;
    readonly bus: DiagramEventMap[K];
    /** Optional enriched records (preferred for remote apply without store lookup). */
    readonly node?: NodeRecord | null;
    readonly connector?: ConnectorRecord | null;
  };
}[SyncEventType];

/** Local-only structure patches — not members of Sync_Event_Set. */
export type DocumentStructurePatch =
  | { readonly type: "group:added"; readonly group: SelectionGroupRecord }
  | { readonly type: "group:removed"; readonly groupId: GroupId }
  | {
      readonly type: "group:updated";
      readonly groupId: GroupId;
      readonly patch: Partial<SelectionGroupRecord>;
    }
  | { readonly type: "document:defaultsChanged"; readonly defaults: DiagramDefaults }
  | {
      readonly type: "document:customColorsChanged";
      readonly customColors: readonly string[];
    };

export type EventPatch = SyncEvent | DocumentStructurePatch;

export type EventBatch = {
  readonly patches: readonly EventPatch[];
};

const STRUCTURE_PATCH_TYPES: ReadonlySet<string> = new Set([
  "group:added",
  "group:removed",
  "group:updated",
  "document:defaultsChanged",
  "document:customColorsChanged",
]);

export function isSyncEvent(value: unknown): value is SyncEvent {
  if (value === null || typeof value !== "object") return false;
  const record = value as { readonly type?: unknown; readonly bus?: unknown };
  return typeof record.type === "string" && isSyncEventType(record.type) && isRecord(record.bus);
}

export function isDocumentStructurePatch(value: unknown): value is DocumentStructurePatch {
  if (value === null || typeof value !== "object") return false;
  const record = value as { readonly type?: unknown };
  return typeof record.type === "string" && STRUCTURE_PATCH_TYPES.has(record.type);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
