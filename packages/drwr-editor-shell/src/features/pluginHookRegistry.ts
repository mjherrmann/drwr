/**
 * Plugin Hook Registry — centralized cross-cutting lifecycle hooks.
 * Shell consumers call slot methods directly; feature artifacts register implementations.
 * Must never import collaboration packages or feature artifact bodies.
 *
 * Image assets and document I/O use {@link DiagramEngine.persistence} — not this registry.
 *
 * Blob-loaded plugins receive `registerHooks` / `pluginHooks` by injection from the
 * shell (`initialize({ hooks })`), so registrations land in this module instance.
 */

import type { DiagramEngine, DocumentMeta } from "@drwr/core";

/** Result of attempting Diagram_CRUD DELETE before local IndexedDB delete. */
export type RemoteDiagramDeleteResult = {
  readonly proceed: boolean;
  readonly message?: string;
};

export const REMOTE_DIAGRAM_DELETE_PROCEED: RemoteDiagramDeleteResult = Object.freeze({
  proceed: true,
});

/**
 * All cross-cutting lifecycle hook slots.
 * Shell consumers call these; feature artifacts register implementations.
 */
export interface PluginHooks {
  /** Display a toast notification. Shell provides; artifact consumes. */
  showToast(message: string): void;

  /** Signal that the active document changed. Shell calls; artifact provides handler. */
  onDocumentActivated(): Promise<void>;

  /** Retrieve the live DiagramEngine. Shell provides; artifact consumes. */
  getEngine(): DiagramEngine | null;

  /** True when a collab session is connected/hosting/joining. */
  isCollabLiveConnected(): boolean;

  /** Sticky or live Session_Id for the active document, or null. */
  getCollabSessionToken(): string | null;

  /**
   * Owner remote diagram delete. `proceed: false` for live-session 409 or a
   * hard cloud error. The shell still deletes the local tab on 404 and on
   * SESSION_ACTIVE (others may remain in the room).
   */
  deleteRemoteDiagram(
    ownerUserId: string,
    diagramId: string,
  ): Promise<RemoteDiagramDeleteResult>;

  /**
   * Owner remote library index (titles only). Empty when not signed in / no CRUD.
   * Shell merges with local IndexedDB for Diagram library / search.
   */
  listRemoteOwnerLibrary(): Promise<readonly DocumentMeta[]>;

  /**
   * Materialize a remote-only owner diagram into IndexedDB before loadDocument.
   * No-op when already local.
   */
  ensureRemoteOwnerDiagram(diagramId: string): Promise<void>;
}

/** No-op defaults for every slot — safe to call when no plugin is loaded. */
const defaults: Readonly<PluginHooks> = Object.freeze({
  showToast: () => {},
  onDocumentActivated: () => Promise.resolve(),
  getEngine: () => null,
  isCollabLiveConnected: () => false,
  getCollabSessionToken: () => null,
  deleteRemoteDiagram: async () => REMOTE_DIAGRAM_DELETE_PROCEED,
  listRemoteOwnerLibrary: async () => [],
  ensureRemoteOwnerDiagram: async () => undefined,
});

/** Mutable record holding the current implementation for each slot. */
const implementations: PluginHooks = { ...defaults };

/**
 * Stable dispatch object. Each method delegates to the current implementation
 * at call time (registered or No_Op_Default).
 */
export const pluginHooks: Readonly<PluginHooks> = Object.freeze({
  showToast: (message: string) => implementations.showToast(message),
  onDocumentActivated: () => implementations.onDocumentActivated(),
  getEngine: () => implementations.getEngine(),
  isCollabLiveConnected: () => implementations.isCollabLiveConnected(),
  getCollabSessionToken: () => implementations.getCollabSessionToken(),
  deleteRemoteDiagram: (ownerUserId: string, diagramId: string) =>
    implementations.deleteRemoteDiagram(ownerUserId, diagramId),
  listRemoteOwnerLibrary: () => implementations.listRemoteOwnerLibrary(),
  ensureRemoteOwnerDiagram: (diagramId: string) =>
    implementations.ensureRemoteOwnerDiagram(diagramId),
});

/** Replace slot implementations. Undefined values are skipped. */
export function registerHooks(hooks: Partial<PluginHooks>): void {
  for (const key of Object.keys(hooks) as Array<keyof PluginHooks>) {
    if (hooks[key] !== undefined) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      implementations[key] = hooks[key] as any;
    }
  }
}

/** Revert named slots to No_Op_Defaults. */
export function deregisterHooks(
  ...slots: ReadonlyArray<keyof PluginHooks>
): void {
  for (const slot of slots) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    implementations[slot] = defaults[slot] as any;
  }
}

/** Test helper — revert all slots to defaults. */
export function resetHooksForTests(): void {
  for (const key of Object.keys(defaults) as Array<keyof PluginHooks>) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    implementations[key] = defaults[key] as any;
  }
}