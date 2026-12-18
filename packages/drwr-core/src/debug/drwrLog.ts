/**
 * Single global drwr logger with per-module opt-in for info/debug.
 *
 * ## Enable modules
 *
 * All modules:
 *   localStorage.setItem("drwr:debug", "1")
 *   // or:  globalThis.__DRWR_DEBUG__ = true
 *
 * Specific modules (comma-separated):
 *   localStorage.setItem("drwr:debug", "collab,events")
 *
 * Per-module (optional level: debug | info | warn):
 *   localStorage.setItem("drwr:debug-collab", "1")
 *   localStorage.setItem("drwr:debug-events", "info")
 *   // or:  globalThis.__DRWR_DEBUG_COLLAB__ = true  (legacy)
 *   // or:  globalThis.__DRWR_DEBUG_EVENTS__ = true  (legacy)
 *
 * Object form:
 *   globalThis.__DRWR_DEBUG__ = { collab: true, events: "info" }
 *
 * ## Disable
 *
 *   localStorage.removeItem("drwr:debug")
 *   localStorage.removeItem("drwr:debug-collab")
 *   localStorage.removeItem("drwr:debug-events")
 *   globalThis.__DRWR_DEBUG__ = false
 *
 * ## Levels
 *
 * - `error` / `warn` — always logged
 * - `info` / `debug` — only when the module is enabled at that level or looser
 *
 * Add new modules to {@link DRWR_LOG_MODULES}.
 */

declare global {
  var __DRWR_DEBUG__:
    | boolean
    | string
    | ReadonlyArray<string>
    | { readonly [module: string]: boolean | DrwrLogLevel | undefined }
    | undefined;
  /** @deprecated Prefer `__DRWR_DEBUG__` / `drwr:debug`. */
  var __DRWR_DEBUG_EVENTS__: boolean | undefined;
  /** @deprecated Prefer `__DRWR_DEBUG__` / `drwr:debug`. */
  var __DRWR_DEBUG_COLLAB__: boolean | undefined;
}

/** Registry of debug modules — add new ones here. */
export const DRWR_LOG_MODULES = ["events", "collab"] as const;
export type DrwrLogModule = (typeof DRWR_LOG_MODULES)[number];

export const DRWR_LOG_LEVELS = ["error", "warn", "info", "debug"] as const;
export type DrwrLogLevel = (typeof DRWR_LOG_LEVELS)[number];

const LEVEL_RANK: Record<DrwrLogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
};

const ALWAYS_ON_MAX_RANK = LEVEL_RANK.warn;

export interface DrwrLogger {
  error(message: string, detail?: unknown): void;
  warn(message: string, detail?: unknown): void;
  info(message: string, detail?: unknown): void;
  debug(message: string, detail?: unknown): void;
}

export function createDrwrLogger(module: DrwrLogModule): DrwrLogger {
  const prefix = `[drwr:${module}]`;
  return {
    error: (message, detail) => writeLog(module, "error", prefix, message, detail),
    warn: (message, detail) => writeLog(module, "warn", prefix, message, detail),
    info: (message, detail) => writeLog(module, "info", prefix, message, detail),
    debug: (message, detail) => writeLog(module, "debug", prefix, message, detail),
  };
}

/** Whether opt-in traces for `module` are enabled (info/debug may still be level-gated). */
export function isDrwrDebugEnabled(module: DrwrLogModule): boolean {
  return resolveModuleMaxRank(module) >= LEVEL_RANK.info;
}

/** Effective max level rank for a module (`warn` when disabled). */
export function resolveModuleMaxRank(module: DrwrLogModule): number {
  const configured = resolveModuleLevel(module);
  if (configured === null) return ALWAYS_ON_MAX_RANK;
  return LEVEL_RANK[configured];
}

function writeLog(
  module: DrwrLogModule,
  level: DrwrLogLevel,
  prefix: string,
  message: string,
  detail: unknown,
): void {
  if (LEVEL_RANK[level] > resolveModuleMaxRank(module)) return;
  const line = `${prefix} ${message}`;
  const sink = consoleSink(level);
  if (detail === undefined) {
    sink(line);
    return;
  }
  sink(line, detail);
}

function consoleSink(level: DrwrLogLevel): (...args: unknown[]) => void {
  switch (level) {
    case "error":
      return console.error.bind(console);
    case "warn":
      return console.warn.bind(console);
    case "info":
      return console.info.bind(console);
    case "debug":
      return console.debug.bind(console);
  }
}

function resolveModuleLevel(module: DrwrLogModule): DrwrLogLevel | null {
  const fromGlobal = levelFromGlobal(module);
  if (fromGlobal !== undefined) return fromGlobal;

  const fromStorage = levelFromStorage(module);
  if (fromStorage !== undefined) return fromStorage;

  return levelFromLegacyFlags(module);
}

function levelFromGlobal(module: DrwrLogModule): DrwrLogLevel | null | undefined {
  const value = globalThis.__DRWR_DEBUG__;
  if (value === undefined) return undefined;
  if (value === false) return null;
  if (value === true) return "debug";
  if (typeof value === "string") return levelFromModuleList(value, module);
  if (typeof value !== "object" || value === null) return undefined;
  if (Array.isArray(value)) {
    return value.map(String).some((entry) => moduleMatches(entry, module)) ? "debug" : null;
  }
  const map = value as {
    readonly [key: string]: boolean | DrwrLogLevel | undefined;
  };
  if (!(module in map)) return undefined;
  const entry = map[module];
  if (entry === true) return "debug";
  if (entry === false) return null;
  if (entry === undefined) return null;
  return parseLevel(entry) ?? null;
}

function levelFromStorage(module: DrwrLogModule): DrwrLogLevel | null | undefined {
  try {
    if (typeof window === "undefined" || typeof localStorage === "undefined") {
      return undefined;
    }
    const all = localStorage.getItem("drwr:debug");
    if (all !== null) {
      const fromAll = levelFromModuleList(all, module);
      if (fromAll !== null) return fromAll;
    }
    const perModule = localStorage.getItem(`drwr:debug-${module}`);
    if (perModule === null) return all !== null ? null : undefined;
    return parseEnableValue(perModule);
  } catch {
    return undefined;
  }
}

function levelFromLegacyFlags(module: DrwrLogModule): DrwrLogLevel | null {
  if (module === "events" && globalThis.__DRWR_DEBUG_EVENTS__ === true) return "debug";
  if (module === "collab" && globalThis.__DRWR_DEBUG_COLLAB__ === true) return "debug";
  return null;
}

function levelFromModuleList(raw: string, module: DrwrLogModule): DrwrLogLevel | null {
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed === "0" || trimmed === "false") return null;
  if (trimmed === "1" || trimmed === "true" || trimmed === "*" || trimmed === "all") {
    return "debug";
  }
  const parts = trimmed.split(/[\s,]+/).filter(Boolean);
  return parts.some((part) => moduleMatches(part, module)) ? "debug" : null;
}

function moduleMatches(entry: string, module: DrwrLogModule): boolean {
  const normalized = entry.trim().toLowerCase();
  return normalized === module || normalized === "*" || normalized === "all";
}

function parseEnableValue(raw: string): DrwrLogLevel | null {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === "" || trimmed === "0" || trimmed === "false") return null;
  if (trimmed === "1" || trimmed === "true") return "debug";
  return parseLevel(trimmed);
}

function parseLevel(raw: string): DrwrLogLevel | null {
  const trimmed = raw.trim().toLowerCase();
  return (DRWR_LOG_LEVELS as readonly string[]).includes(trimmed)
    ? (trimmed as DrwrLogLevel)
    : null;
}
