/**
 * Non-document app settings in the shared `drwr` IndexedDB database.
 */

import {
  APP_SETTINGS_STORE_NAME,
  openDrwrDatabase,
  type OpenDrwrDatabaseOptions,
} from "./drwrDatabase";

export const ANONYMOUS_USER_ID_KEY = "anonymousUserId";

/** IndexedDB setting ids for installed plugins: `pluginInstall:<encodeURIComponent(url)>`. */
export const PLUGIN_INSTALL_KEY_PREFIX = "pluginInstall:";

/** Legacy unlock prefix — ignored by plugin install list/restore. */
export const FEATURE_UNLOCK_KEY_PREFIX = "featureUnlock:";

/** Persisted plugin install (HTTPS URL + optional SRI + enable flag). */
export type PluginInstallRecord = {
  readonly url: string;
  readonly integrity?: string;
  /**
   * When `false`, restore skips this install. Omitted or `true` means enabled.
   */
  readonly enabled?: boolean;
};

export interface AppSettingRecord {
  readonly id: string;
  readonly value: string;
}

/** True unless the install is explicitly disabled. */
export function isPluginInstallEnabled(install: PluginInstallRecord): boolean {
  return install.enabled !== false;
}

function buildPluginInstallPayload(install: PluginInstallRecord): PluginInstallRecord {
  const payload: {
    url: string;
    integrity?: string;
    enabled?: boolean;
  } = { url: install.url };
  if (install.integrity !== undefined && install.integrity.length > 0) {
    payload.integrity = install.integrity;
  }
  if (install.enabled === false) {
    payload.enabled = false;
  }
  return payload;
}

function parsePluginInstallRecord(value: string): PluginInstallRecord | null {
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed === null || typeof parsed !== "object") {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    const url = record.url;
    if (typeof url !== "string" || url.length === 0) {
      return null;
    }
    const integrity =
      typeof record.integrity === "string" && record.integrity.length > 0
        ? record.integrity
        : undefined;
    const enabled = typeof record.enabled === "boolean" ? record.enabled : undefined;
    return buildPluginInstallPayload({
      url,
      ...(integrity !== undefined ? { integrity } : {}),
      ...(enabled !== undefined ? { enabled } : {}),
    });
  } catch {
    return null;
  }
}

export function pluginInstallSettingId(normalizedUrl: string): string {
  return `${PLUGIN_INSTALL_KEY_PREFIX}${encodeURIComponent(normalizedUrl)}`;
}

function runSettingsTransaction<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(APP_SETTINGS_STORE_NAME, mode);
    const store = tx.objectStore(APP_SETTINGS_STORE_NAME);
    const request = operation(store);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error("IndexedDB appSettings request failed"));
  });
}

function mintAnonymousUserId(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  return `anon-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * Load or create the durable anonymous analytics user id in IndexedDB.
 * Survives reloads for the same origin / database.
 */
export async function getOrCreateAnonymousUserId(
  options: OpenDrwrDatabaseOptions = {},
): Promise<string> {
  const db = await openDrwrDatabase(options);
  try {
    const existing = await runSettingsTransaction<AppSettingRecord | undefined>(
      db,
      "readonly",
      (store) => store.get(ANONYMOUS_USER_ID_KEY),
    );
    if (existing !== undefined && typeof existing.value === "string" && existing.value.length > 0) {
      return existing.value;
    }

    const value = mintAnonymousUserId();
    const record: AppSettingRecord = { id: ANONYMOUS_USER_ID_KEY, value };
    await runSettingsTransaction(db, "readwrite", (store) => store.put(record));
    return value;
  } finally {
    db.close();
  }
}

/**
 * Persist Plugin_Install_State for a normalized plugin URL.
 * Value is JSON `{"url","integrity"?,"enabled"?}` (`enabled` only when false).
 */
export async function putPluginInstall(
  install: PluginInstallRecord,
  options: OpenDrwrDatabaseOptions = {},
): Promise<void> {
  if (install.url.length === 0) {
    throw new Error("Plugin install requires a non-empty url");
  }
  const db = await openDrwrDatabase(options);
  try {
    const record: AppSettingRecord = {
      id: pluginInstallSettingId(install.url),
      value: JSON.stringify(buildPluginInstallPayload(install)),
    };
    await runSettingsTransaction(db, "readwrite", (store) => store.put(record));
  } finally {
    db.close();
  }
}

/** Install record for `normalizedUrl`, or null if missing / unparseable. */
export async function getPluginInstall(
  normalizedUrl: string,
  options: OpenDrwrDatabaseOptions = {},
): Promise<PluginInstallRecord | null> {
  const db = await openDrwrDatabase(options);
  try {
    const existing = await runSettingsTransaction<AppSettingRecord | undefined>(
      db,
      "readonly",
      (store) => store.get(pluginInstallSettingId(normalizedUrl)),
    );
    if (existing === undefined || typeof existing.value !== "string") {
      return null;
    }
    return parsePluginInstallRecord(existing.value);
  } finally {
    db.close();
  }
}

/** True when a parseable install exists for `normalizedUrl`. */
export async function isPluginInstalled(
  normalizedUrl: string,
  options: OpenDrwrDatabaseOptions = {},
): Promise<boolean> {
  return (await getPluginInstall(normalizedUrl, options)) !== null;
}

/** Delete a persisted plugin install. */
export async function removePluginInstall(
  normalizedUrl: string,
  options: OpenDrwrDatabaseOptions = {},
): Promise<void> {
  const db = await openDrwrDatabase(options);
  try {
    await runSettingsTransaction(db, "readwrite", (store) =>
      store.delete(pluginInstallSettingId(normalizedUrl)),
    );
  } finally {
    db.close();
  }
}

/**
 * All parseable plugin installs.
 * Legacy `featureUnlock:` records are omitted.
 */
export async function listPluginInstalls(
  options: OpenDrwrDatabaseOptions = {},
): Promise<readonly PluginInstallRecord[]> {
  const db = await openDrwrDatabase(options);
  try {
    const records = await runSettingsTransaction<AppSettingRecord[]>(
      db,
      "readonly",
      (store) => store.getAll(),
    );
    const out: PluginInstallRecord[] = [];
    for (const record of records ?? []) {
      if (
        typeof record?.id !== "string" ||
        !record.id.startsWith(PLUGIN_INSTALL_KEY_PREFIX) ||
        typeof record.value !== "string"
      ) {
        continue;
      }
      const install = parsePluginInstallRecord(record.value);
      if (install === null) {
        continue;
      }
      out.push(install);
    }
    return out;
  } finally {
    db.close();
  }
}
