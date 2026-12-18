/**
 * Typed synchronous publish/subscribe channel for diagram events.
 *
 * Dispatch is synchronous and multi-subscriber: every handler registered for an
 * event type is invoked in registration order. A throwing subscriber is caught
 * and logged so that it does not block sibling subscribers or propagate to the
 * emitter (Requirement 4.10).
 */

import type { DiagramEventHandler, DiagramEventMap, DiagramEventType } from "./eventMap";
import { debugEvent } from "./eventDebug";

export interface IDiagramEventBus {
  on<K extends DiagramEventType>(type: K, handler: DiagramEventHandler<K>): () => void;
  off<K extends DiagramEventType>(type: K, handler: DiagramEventHandler<K>): void;
  emit<K extends DiagramEventType>(type: K, payload: DiagramEventMap[K]): void;
}

type AnyHandler = (payload: unknown) => void;

export class DiagramEventBus implements IDiagramEventBus {
  private readonly handlers = new Map<DiagramEventType, Set<AnyHandler>>();

  /**
   * Subscribe to `type`. Returns an unsubscribe function; calling it is
   * equivalent to `off(type, handler)`.
   */
  on<K extends DiagramEventType>(type: K, handler: DiagramEventHandler<K>): () => void {
    let set = this.handlers.get(type);
    if (!set) {
      set = new Set<AnyHandler>();
      this.handlers.set(type, set);
    }
    set.add(handler as AnyHandler);
    return () => this.off(type, handler);
  }

  off<K extends DiagramEventType>(type: K, handler: DiagramEventHandler<K>): void {
    const set = this.handlers.get(type);
    if (!set) return;
    set.delete(handler as AnyHandler);
    if (set.size === 0) this.handlers.delete(type);
  }

  emit<K extends DiagramEventType>(type: K, payload: DiagramEventMap[K]): void {
    debugEvent(`bus emit ${type}`, payload);
    const set = this.handlers.get(type);
    if (!set) return;
    // Snapshot so that handlers may (un)subscribe during dispatch without
    // mutating the set being iterated.
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[drwr] subscriber for "${type}" threw during dispatch:`, error);
      }
    }
  }
}
