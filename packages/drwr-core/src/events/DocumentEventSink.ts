/**
 * Document_Event_Sink — observer contract for document-mutation fans (e.g. collab).
 */

import type { IDocumentStore } from "../store/DocumentStore";
import type { DiagramEventMap, DiagramEventType } from "./eventMap";

/** Who caused the store mutation that produced the bus event. */
export type EventOrigin = "local" | "remote";

export interface SinkContext {
  readonly documentStore: IDocumentStore;
  readonly origin: EventOrigin;
}

export interface DocumentEventSink {
  readonly id: string;
  readonly events: readonly DiagramEventType[];
  onEvent<K extends DiagramEventType>(
    type: K,
    payload: DiagramEventMap[K],
    ctx: SinkContext,
  ): void;
}
