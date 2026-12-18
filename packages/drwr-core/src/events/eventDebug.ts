/**
 * Opt-in event tracing — backed by the shared {@link createDrwrLogger}.
 *
 * Prefer enabling via the global logger:
 *
 *   localStorage.setItem("drwr:debug", "events")
 *   // or:  localStorage.setItem("drwr:debug-events", "1")
 *
 * See `src/debug/drwrLog.ts` for all modules and levels.
 */

import { createDrwrLogger } from "../debug/drwrLog";

const log = createDrwrLogger("events");

/** Log a labeled event trace when the events module is debug-enabled. */
export function debugEvent(label: string, detail?: unknown): void {
  log.debug(label, detail);
}
