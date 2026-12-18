/**
 * In-memory DiagramEngine with the standard shape/connector plugin set.
 */

import { DiagramEngine, PluginHost, type DiagramPlugin } from "@drwr/core";
import { connectorsPlugin } from "@drwr/plugin-connectors";
import { selectionAlignPlugin } from "@drwr/plugin-selection-align";
import { selectionGroupsPlugin } from "@drwr/plugin-selection-groups";
import { basicShapesPlugin } from "@drwr/plugin-shapes-basic";
import { contentShapesPlugin } from "@drwr/plugin-shapes-content";
import { frameShapesPlugin } from "@drwr/plugin-shapes-frame";

/** Default plugins used for markdown/docs embeds (no IndexedDB, no selection UI). */
export const DEFAULT_EMBED_PLUGINS: readonly DiagramPlugin[] = [
  basicShapesPlugin,
  contentShapesPlugin,
  frameShapesPlugin,
  connectorsPlugin,
  selectionGroupsPlugin,
  selectionAlignPlugin,
];

/**
 * Construct a DiagramEngine wired for offscreen embed rendering.
 * When `plugins` is omitted, registers {@link DEFAULT_EMBED_PLUGINS}.
 */
export function createEmbedEngine(plugins?: readonly DiagramPlugin[]): DiagramEngine {
  const pluginHost = new PluginHost();
  const engine = new DiagramEngine({ pluginHost });
  const list = plugins ?? DEFAULT_EMBED_PLUGINS;
  for (const plugin of list) {
    engine.registerPlugin(plugin);
  }
  return engine;
}
