/**
 * Document_Event_Router — registers DocumentEventSink observers on the event bus
 * and stamps each delivery with the current EventOrigin.
 */

import type { IDocumentStore } from "../store/DocumentStore";
import type {
  DocumentEventSink,
  EventOrigin,
  SinkContext,
} from "./DocumentEventSink";
import type { IDiagramEventBus } from "./DiagramEventBus";
import type { DiagramEventMap, DiagramEventType } from "./eventMap";

export interface DocumentEventRouterOptions {
  readonly eventBus: IDiagramEventBus;
  readonly documentStore: IDocumentStore;
}

interface RegisteredSink {
  readonly sink: DocumentEventSink;
  readonly unsubscribers: readonly (() => void)[];
}

export class DocumentEventRouter {
  private readonly eventBus: IDiagramEventBus;
  private readonly documentStore: IDocumentStore;
  private readonly sinks = new Map<string, RegisteredSink>();
  private origin: EventOrigin = "local";
  private disposed = false;

  constructor(options: DocumentEventRouterOptions) {
    this.eventBus = options.eventBus;
    this.documentStore = options.documentStore;
  }

  register(sink: DocumentEventSink): () => void {
    this.assertNotDisposed();
    if (this.sinks.has(sink.id)) {
      throw new Error(`DocumentEventRouter: sink id "${sink.id}" already registered`);
    }
    const unsubscribers = sink.events.map((type) =>
      this.eventBus.on(type, (payload) => {
        this.deliver(sink, type, payload);
      }),
    );
    this.sinks.set(sink.id, { sink, unsubscribers });
    return () => this.unregister(sink.id);
  }

  unregister(sinkId: string): void {
    const registered = this.sinks.get(sinkId);
    if (registered === undefined) return;
    for (const unsubscribe of registered.unsubscribers) {
      unsubscribe();
    }
    this.sinks.delete(sinkId);
  }

  setOrigin(origin: EventOrigin): void {
    this.assertNotDisposed();
    this.origin = origin;
  }

  getOrigin(): EventOrigin {
    return this.origin;
  }

  /** Run `fn` with a temporary origin, restoring the previous value afterward. */
  withOrigin<T>(origin: EventOrigin, fn: () => T): T {
    this.assertNotDisposed();
    const previous = this.origin;
    this.origin = origin;
    try {
      return fn();
    } finally {
      this.origin = previous;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    for (const sinkId of [...this.sinks.keys()]) {
      this.unregister(sinkId);
    }
    this.disposed = true;
  }

  private deliver<K extends DiagramEventType>(
    sink: DocumentEventSink,
    type: K,
    payload: DiagramEventMap[K],
  ): void {
    const ctx: SinkContext = {
      documentStore: this.documentStore,
      origin: this.origin,
    };
    try {
      sink.onEvent(type, payload, ctx);
    } catch (error) {
      console.error(`[drwr] DocumentEventSink "${sink.id}" threw for "${type}":`, error);
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error("DocumentEventRouter: disposed");
    }
  }
}
