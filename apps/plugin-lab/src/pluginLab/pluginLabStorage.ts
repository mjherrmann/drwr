import type { PluginLabMode } from "./pluginLabMode";

function storageKey(mode: PluginLabMode): string {
  return `drwr:pluginLab:${mode}:enabled`;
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