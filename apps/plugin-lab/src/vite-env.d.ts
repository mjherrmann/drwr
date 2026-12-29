/// <reference types="vite/client" />

import type { PluginLabMode } from "./pluginLab/pluginLabMode";

declare global {
  const __PLUGIN_LAB_BOOT_MODE__: PluginLabMode | null;
}

export {};