/**
 * Generic Plugin_Artifact URL validation, SRI verify, and fetch loader.
 */

import type { CollabAuthProviders } from "./collabAuthBridge";
import type { CollabRuntimeBridgeOverrides } from "./collabRuntimeBridge";
import type { PluginHooks } from "./pluginHookRegistry";

const SRI_SHA256_PATTERN = /^sha256-[A-Za-z0-9+/]+=*$/;

/** Hook registry access injected by the shell into artifact `initialize()`. */
export type PluginHookAccess = {
  readonly pluginHooks: Readonly<PluginHooks>;
  readonly registerHooks: (hooks: Partial<PluginHooks>) => void;
};

/** Options passed into Plugin_Artifact `initialize()` after install/restore. */
export type PluginInitializeOptions = {
  readonly sourceUrl?: string;
  readonly hooks: PluginHookAccess;
  /**
   * Shell bridge snapshots — must be passed in (not imported by the artifact).
   * Blob bundles that `import("./collabAuthBridge")` get a separate empty module.
   */
  readonly authProviders?: CollabAuthProviders;
  readonly runtimeOverrides?: CollabRuntimeBridgeOverrides;
};

export type PluginModule = {
  initialize(options?: PluginInitializeOptions): void | Promise<void>;
};

export type FetchPluginModuleDeps = {
  readonly fetch?: typeof fetch;
  readonly importModule?: (url: string) => Promise<PluginModule>;
  readonly digestSha256?: (bytes: ArrayBuffer) => Promise<ArrayBuffer>;
  /**
   * Optional Bearer token for first-party API fetches that require Authorization.
   * Presigned S3 GET URLs typically do not need this.
   */
  readonly authorization?: string;
};

export function normalizePluginUrl(url: string): string {
  const trimmed = url.trim();
  const parsed = new URL(trimmed);
  return parsed.href;
}

/**
 * True when the URL is an AWS SigV4 capability link (short-lived S3 GET).
 * These must not be persisted as Plugin_Install_State — they expire (often ≤60s)
 * and restore would 403 with AccessDenied / Request has expired.
 */
export function isEphemeralPresignedPluginUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return (
      parsed.searchParams.has("X-Amz-Signature") ||
      parsed.searchParams.has("X-Amz-Algorithm")
    );
  } catch {
    return false;
  }
}

export function isWellFormedPluginUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol === "https:") {
      return true;
    }
    if (parsed.protocol === "http:") {
      return parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    }
    return false;
  } catch {
    return false;
  }
}

export function isWellFormedSriHash(value: string): boolean {
  return SRI_SHA256_PATTERN.test(value.trim());
}

/**
 * Sibling Dedicated Worker URL: replace trailing `.js` with `.worker.js`
 * (preserves query/hash by operating on pathname via URL API).
 */
export function deriveWorkerSiblingUrl(sourceUrl: string): string {
  const parsed = new URL(sourceUrl);
  if (parsed.pathname.endsWith(".js") && !parsed.pathname.endsWith(".worker.js")) {
    parsed.pathname = `${parsed.pathname.slice(0, -3)}.worker.js`;
  } else {
    parsed.pathname = `${parsed.pathname}.worker.js`;
  }
  return parsed.href;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  if (typeof globalThis.btoa !== "function") {
    throw new Error("btoa is unavailable for SRI encoding");
  }
  return globalThis.btoa(binary);
}

async function defaultDigestSha256(bytes: ArrayBuffer): Promise<ArrayBuffer> {
  if (typeof globalThis.crypto?.subtle?.digest !== "function") {
    throw new Error("Web Crypto SubtleCrypto.digest is unavailable");
  }
  return globalThis.crypto.subtle.digest("SHA-256", bytes);
}

export async function verifySha256Integrity(
  bytes: ArrayBuffer,
  sri: string,
  digestSha256: (bytes: ArrayBuffer) => Promise<ArrayBuffer> = defaultDigestSha256,
): Promise<boolean> {
  const trimmed = sri.trim();
  if (!isWellFormedSriHash(trimmed)) {
    return false;
  }
  const expected = trimmed.slice("sha256-".length);
  const digest = await digestSha256(bytes);
  const actual = bytesToBase64(new Uint8Array(digest));
  return actual === expected;
}

async function defaultImportModule(url: string): Promise<PluginModule> {
  const mod: unknown = await import(/* @vite-ignore */ url);
  if (
    mod === null ||
    typeof mod !== "object" ||
    typeof (mod as { initialize?: unknown }).initialize !== "function"
  ) {
    throw new Error("Plugin artifact did not export initialize()");
  }
  return mod as PluginModule;
}

/**
 * Fetch the artifact as bytes, optionally verify SRI, then dynamic-import via blob URL.
 */
export async function fetchAndImportPlugin(
  url: string,
  integrity: string | undefined,
  deps: FetchPluginModuleDeps = {},
): Promise<PluginModule> {
  if (!isWellFormedPluginUrl(url)) {
    throw new Error("Ill-formed plugin URL");
  }
  if (integrity !== undefined && integrity.length > 0 && !isWellFormedSriHash(integrity)) {
    throw new Error("Ill-formed plugin integrity");
  }

  const normalized = normalizePluginUrl(url);
  const fetchFn = deps.fetch ?? globalThis.fetch.bind(globalThis);
  const headers: HeadersInit | undefined =
    deps.authorization !== undefined && deps.authorization.length > 0
      ? { Authorization: deps.authorization.startsWith("Bearer ")
          ? deps.authorization
          : `Bearer ${deps.authorization}` }
      : undefined;
  const response = await fetchFn(normalized, headers !== undefined ? { headers } : undefined);
  if (!response.ok) {
    throw new Error(`Plugin artifact fetch failed: HTTP ${response.status}`);
  }

  const bytes = await response.arrayBuffer();
  if (integrity !== undefined && integrity.length > 0) {
    const ok = await verifySha256Integrity(bytes, integrity, deps.digestSha256);
    if (!ok) {
      throw new Error("Plugin artifact integrity mismatch");
    }
  }

  const blob = new Blob([bytes], { type: "text/javascript" });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const importModule = deps.importModule ?? defaultImportModule;
    return await importModule(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
