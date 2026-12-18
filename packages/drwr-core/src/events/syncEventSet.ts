/**
 * Sync_Event_Set — document mutation bus events that collaboration sinks may
 * forward as Diagram_Rpc traffic. Viewport, selection, and preview events are
 * intentionally excluded.
 *
 * Full_Sync_Event_Set (Document_Mutating_Event) — generic predicate that includes
 * all events which mutate serializable DiagramDocument state. Derived by prefix
 * convention so new event types are automatically included.
 */

import type { DiagramEventType } from "./eventMap";

export const SYNC_EVENT_SET = [
  "node:added",
  "node:removed",
  "node:moved",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "node:styled",
  "connector:added",
  "connector:removed",
  "connector:styled",
  "connector:zChanged",
  "connector:routingChanged",
  "connector:waypoint:added",
  "connector:waypoint:moved",
  "connector:waypoint:removed",
  "connector:endpoint:changed",
] as const satisfies readonly DiagramEventType[];

export type SyncEventType = (typeof SYNC_EVENT_SET)[number];

const SYNC_EVENT_SET_LOOKUP: ReadonlySet<string> = new Set(SYNC_EVENT_SET);

export function isSyncEventType(type: string): type is SyncEventType {
  return SYNC_EVENT_SET_LOOKUP.has(type);
}

/**
 * Lifecycle/UI events that share a mutating prefix but do NOT mutate the
 * serializable DiagramDocument.
 */
const NON_MUTATING_EVENTS: ReadonlySet<string> = new Set([
  "document:loaded",
  "document:saved",
  "document:saveStarted",
  "document:saveFailed",
  "document:listChanged",
]);

/**
 * Prefixes of event types that mutate the serializable DiagramDocument.
 * Any event matching one of these prefixes (and not in NON_MUTATING_EVENTS)
 * is a Document_Mutating_Event.
 */
const MUTATING_PREFIXES: readonly string[] = [
  "node:",
  "connector:",
  "group:",
  "document:renamed",
  "document:defaultsChanged",
  "document:customColorsChanged",
];

/**
 * Generic predicate: returns true for any event type that mutates the
 * serializable DiagramDocument state. New event types matching a mutating
 * prefix are automatically included without editing this file.
 */
export function isDocumentMutatingEvent(type: string): boolean {
  if (NON_MUTATING_EVENTS.has(type)) return false;
  return MUTATING_PREFIXES.some((prefix) => type.startsWith(prefix));
}
