/**
 * Plugin_Loader: validate URL (+ optional SRI), persist install, fetch and initialize.
 */

import {
  getPluginInstall,
  isPluginInstallEnabled,
  listPluginInstalls,
  putPluginInstall,
  removePluginInstall,
  type PluginInstallRecord,
} from "@drwr/core";

import { getCollabAuthProviders } from "./collabAuthBridge";
import { getCollabRuntimeOverrides } from "./collabRuntimeBridge";
import {
  fetchAndImportPlugin,
  isEphemeralPresignedPluginUrl,
  isWellFormedPluginUrl,
  isWellFormedSriHash,
  normalizePluginUrl,
  type FetchPluginModuleDeps,
  type PluginHookAccess,
  type PluginModule,
} from "./pluginArtifactLoader";
import { pluginHooks, registerHooks } from "./pluginHookRegistry";
import {
  clearPluginInitialized,
  isPluginInitialized,
  markPluginInitialized,
} from "./pluginRuntime";

export type InstallResult =
  | { readonly ok: true; readonly url: string }
  | {
      readonly ok: false;
      readonly reason: "invalid_input" | "load_failed";
    };

export type SetPluginEnabledResult =
  | { readonly ok: true; readonly needsReload: boolean }
  | { readonly ok: false; readonly reason: "not_found" | "load_failed" };

export interface PluginLoaderDeps {
  readonly putPluginInstall?: (install: PluginInstallRecord) => Promise<void>;
  readonly getPluginInstall?: (
    normalizedUrl: string,
  ) => Promise<PluginInstallRecord | null>;
  readonly listPluginInstalls?: () => Promise<readonly PluginInstallRecord[]>;
  readonly removePluginInstall?: (normalizedUrl: string) => Promise<void>;
  readonly isPluginInitialized?: (url: string) => boolean;
  readonly markPluginInitialized?: (url: string) => void;
  readonly clearPluginInitialized?: (url: string) => void;
  readonly fetchAndImportPlugin?: (
    url: string,
    integrity: string | undefined,
    deps?: FetchPluginModuleDeps,
  ) => Promise<PluginModule>;
  /**
   * When false, load the artifact without writing Plugin_Install_State.
   * Required for first-party S3 presigned URLs (they expire; must not be IDB secrets).
   */
  readonly persistInstall?: boolean;
}

function resolveDeps(
  deps: PluginLoaderDeps = {},
): Required<Omit<PluginLoaderDeps, "persistInstall">> & {
  readonly persistInstall: boolean;
} {
  return {
    putPluginInstall: deps.putPluginInstall ?? putPluginInstall,
    getPluginInstall: deps.getPluginInstall ?? getPluginInstall,
    listPluginInstalls: deps.listPluginInstalls ?? listPluginInstalls,
    removePluginInstall: deps.removePluginInstall ?? removePluginInstall,
    isPluginInitialized: deps.isPluginInitialized ?? isPluginInitialized,
    markPluginInitialized: deps.markPluginInitialized ?? markPluginInitialized,
    clearPluginInitialized: deps.clearPluginInitialized ?? clearPluginInitialized,
    fetchAndImportPlugin: deps.fetchAndImportPlugin ?? fetchAndImportPlugin,
    persistInstall: deps.persistInstall !== false,
  };
}

function normalizeIntegrity(integrity: string | undefined): string | undefined {
  if (integrity === undefined) {
    return undefined;
  }
  const trimmed = integrity.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

/**
 * Validate URL (+ optional integrity); on success persist and load the artifact.
 */
export async function tryInstallPlugin(
  url: string,
  integrity?: string,
  deps: PluginLoaderDeps = {},
): Promise<InstallResult> {
  const d = resolveDeps(deps);
  const integrityNorm = normalizeIntegrity(integrity);

  if (!isWellFormedPluginUrl(url)) {
    return { ok: false, reason: "invalid_input" };
  }
  if (integrityNorm !== undefined && !isWellFormedSriHash(integrityNorm)) {
    return { ok: false, reason: "invalid_input" };
  }

  const normalizedUrl = normalizePluginUrl(url);
  // Never persist SigV4 capability URLs — even if caller forgot persistInstall: false.
  const shouldPersist =
    d.persistInstall && !isEphemeralPresignedPluginUrl(normalizedUrl);
  if (shouldPersist) {
    const install: PluginInstallRecord =
      integrityNorm !== undefined
        ? { url: normalizedUrl, integrity: integrityNorm }
        : { url: normalizedUrl };
    await d.putPluginInstall(install);
  }

  try {
    await loadAndInitialize(normalizedUrl, integrityNorm, deps);
    return { ok: true, url: normalizedUrl };
  } catch {
    return { ok: false, reason: "load_failed" };
  }
}

/**
 * Fetch Plugin_Artifact and initialize if not already initialized this session.
 */
export async function loadAndInitialize(
  url: string,
  integrity: string | undefined,
  deps: PluginLoaderDeps = {},
): Promise<void> {
  const d = resolveDeps(deps);
  const normalizedUrl = normalizePluginUrl(url);
  if (d.isPluginInitialized(normalizedUrl)) {
    return;
  }

  const hooks: PluginHookAccess = { pluginHooks, registerHooks };
  const mod = await d.fetchAndImportPlugin(normalizedUrl, integrity);
  await mod.initialize({
    sourceUrl: normalizedUrl,
    hooks,
    authProviders: getCollabAuthProviders(),
    runtimeOverrides: getCollabRuntimeOverrides(),
  });
  d.markPluginInitialized(normalizedUrl);
}

/**
 * Restore previously installed plugins from Plugin_Install_State (no toast).
 * Disabled installs and legacy featureUnlock records are skipped.
 */
export async function restoreInstalledPlugins(deps: PluginLoaderDeps = {}): Promise<void> {
  const d = resolveDeps(deps);
  let records: readonly PluginInstallRecord[];
  try {
    records = await d.listPluginInstalls();
  } catch (error: unknown) {
    console.error("Failed to list plugin installs for restore", error);
    return;
  }

  for (const record of records) {
    if (!isPluginInstallEnabled(record)) {
      continue;
    }
    // Stale first-party / S3 presigns left in IDB — drop and skip (re-presign path).
    if (isEphemeralPresignedPluginUrl(record.url)) {
      try {
        await d.removePluginInstall(normalizePluginUrl(record.url));
      } catch (error: unknown) {
        console.error(
          `Failed to remove expired presigned plugin install "${record.url}"`,
          error,
        );
      }
      continue;
    }
    try {
      await loadAndInitialize(record.url, record.integrity, deps);
    } catch (error: unknown) {
      console.error(`Failed to restore plugin "${record.url}"`, error);
    }
  }
}

/**
 * Enable or disable a persisted install. Disable of an already-initialized
 * plugin returns `needsReload` because PluginHost cannot unload mid-session.
 */
export async function setPluginEnabled(
  url: string,
  enabled: boolean,
  deps: PluginLoaderDeps = {},
): Promise<SetPluginEnabledResult> {
  const d = resolveDeps(deps);
  const normalizedUrl = normalizePluginUrl(url);
  const existing = await d.getPluginInstall(normalizedUrl);
  if (existing === null) {
    return { ok: false, reason: "not_found" };
  }

  const next: PluginInstallRecord = enabled
    ? existing.integrity !== undefined
      ? { url: existing.url, integrity: existing.integrity }
      : { url: existing.url }
    : existing.integrity !== undefined
      ? { url: existing.url, integrity: existing.integrity, enabled: false }
      : { url: existing.url, enabled: false };

  await d.putPluginInstall(next);

  if (!enabled) {
    const wasInitialized = d.isPluginInitialized(normalizedUrl);
    d.clearPluginInitialized(normalizedUrl);
    return { ok: true, needsReload: wasInitialized };
  }

  try {
    await loadAndInitialize(normalizedUrl, existing.integrity, deps);
    return { ok: true, needsReload: false };
  } catch {
    return { ok: false, reason: "load_failed" };
  }
}

/** Remove persisted install and clear in-session initialized flag. */
export async function uninstallPlugin(
  url: string,
  deps: PluginLoaderDeps = {},
): Promise<void> {
  const d = resolveDeps(deps);
  const normalizedUrl = normalizePluginUrl(url);
  await d.removePluginInstall(normalizedUrl);
  d.clearPluginInitialized(normalizedUrl);
}
