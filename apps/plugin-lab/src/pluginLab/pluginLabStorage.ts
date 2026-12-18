import type { PluginLabMode } from "./pluginLabMode";

function storageKey(mode: PluginLabMode): string {
  return `drwr:pluginLab:${mode}:enabled`;
}

function storageKeyBuiltinTools(mode: PluginLabMode): string {
  return `drwr:pluginLab:${mode}:builtinTools`;
}

export function readEnabledPluginIds(mode: PluginLabMode): ReadonlySet<string> {
  try {
    const raw = localStorage.getItem(storageKey(mode));
    if (raw === null) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((id): id is string => typeof id === "string" && id.length > 0));
  } catch {
    return new Set();
  }
}

export function writeEnabledPluginIds(mode: PluginLabMode, ids: ReadonlySet<string>): void {
  try {
    localStorage.setItem(storageKey(mode), JSON.stringify([...ids]));
  } catch {
    // ignore
  }
}

export function readBuiltinToolsEnabled(mode: PluginLabMode): boolean {
  try {
    const raw = localStorage.getItem(storageKeyBuiltinTools(mode));
    if (raw === null) return true;
    return raw === "1";
  } catch {
    return true;
  }
}

export function writeBuiltinToolsEnabled(mode: PluginLabMode, enabled: boolean): void {
  try {
    localStorage.setItem(storageKeyBuiltinTools(mode), enabled ? "1" : "0");
  } catch {
    // ignore
  }
}