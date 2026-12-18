import {
  DiagramEngine,
  LocalTemplateCatalogStore,
  PluginHost,
  createEmptyDocument,
  type DiagramPlugin,
} from "@drwr/core";
import {
  INDEXED_DB_PERSISTENCE_PLUGIN_ID,
  PERSISTENCE_PLUGIN_ID,
  indexedDbPersistencePlugin,
} from "@drwr/plugin-persistence-indexeddb";
import {
  MEMORY_PERSISTENCE_PLUGIN_ID,
  memoryPersistencePlugin,
} from "@drwr/plugin-persistence-memory";
import { connectorsPlugin, CONNECTORS_PLUGIN_ID } from "@drwr/plugin-connectors";
import {
  exportDrawioPlugin,
  EXPORT_DRAWIO_PLUGIN_ID,
} from "@drwr/plugin-export-drawio";
import {
  exportImagePlugin,
  EXPORT_IMAGE_PLUGIN_ID,
} from "@drwr/plugin-export-image";
import {
  exportJsonPlugin,
  EXPORT_JSON_PLUGIN_ID,
} from "@drwr/plugin-export-json";
import {
  formatPainterPlugin,
  FORMAT_PAINTER_PLUGIN_ID,
} from "@drwr/plugin-format-painter";
import {
  selectionAlignPlugin,
  SELECTION_ALIGN_PLUGIN_ID,
} from "@drwr/plugin-selection-align";
import {
  selectionGroupsPlugin,
  SELECTION_GROUPS_PLUGIN_ID,
} from "@drwr/plugin-selection-groups";
import { registerSelectionGroupsFileMenuOverlays } from "@drwr/plugin-selection-groups/shell";
import {
  basicShapesPlugin,
  BASIC_SHAPES_PLUGIN_ID,
} from "@drwr/plugin-shapes-basic";
import {
  contentShapesPlugin,
  CONTENT_SHAPES_PLUGIN_ID,
} from "@drwr/plugin-shapes-content";
import {
  frameShapesPlugin,
  FRAME_SHAPES_PLUGIN_ID,
} from "@drwr/plugin-shapes-frame";

import { installSelectionToolUi } from "../selectionTools/installSelectionToolUi";

export {
  INDEXED_DB_PERSISTENCE_PLUGIN_ID,
  MEMORY_PERSISTENCE_PLUGIN_ID,
  PERSISTENCE_PLUGIN_ID,
};

/** Isolated IndexedDB for the plugin editor lab (not production data). */
export const PLUGIN_LAB_DB_NAME = "drwr-plugin-lab";

/** Shape/feature plugins (persistence plugins are separate). */
const DIAGRAM_PLUGINS: readonly { readonly id: string; readonly plugin: DiagramPlugin }[] = [
  { id: BASIC_SHAPES_PLUGIN_ID, plugin: basicShapesPlugin },
  { id: CONTENT_SHAPES_PLUGIN_ID, plugin: contentShapesPlugin },
  { id: FRAME_SHAPES_PLUGIN_ID, plugin: frameShapesPlugin },
  { id: CONNECTORS_PLUGIN_ID, plugin: connectorsPlugin },
  { id: SELECTION_GROUPS_PLUGIN_ID, plugin: selectionGroupsPlugin },
  { id: SELECTION_ALIGN_PLUGIN_ID, plugin: selectionAlignPlugin },
  { id: FORMAT_PAINTER_PLUGIN_ID, plugin: formatPainterPlugin },
  { id: EXPORT_JSON_PLUGIN_ID, plugin: exportJsonPlugin },
  { id: EXPORT_DRAWIO_PLUGIN_ID, plugin: exportDrawioPlugin },
  { id: EXPORT_IMAGE_PLUGIN_ID, plugin: exportImagePlugin },
];

export const DIAGRAM_PRODUCT_PLUGIN_IDS: readonly string[] = DIAGRAM_PLUGINS.map(
  (entry) => entry.id,
);

export const ALL_PRODUCT_PLUGIN_IDS: readonly string[] = [
  INDEXED_DB_PERSISTENCE_PLUGIN_ID,
  ...DIAGRAM_PRODUCT_PLUGIN_IDS,
];

const LEGACY_PERSISTENCE_PLUGIN_ID = "persistence";

function wantsIndexedDbPersistence(enabledPluginIds: ReadonlySet<string>): boolean {
  return (
    enabledPluginIds.has(INDEXED_DB_PERSISTENCE_PLUGIN_ID) ||
    enabledPluginIds.has(PERSISTENCE_PLUGIN_ID) ||
    enabledPluginIds.has(LEGACY_PERSISTENCE_PLUGIN_ID)
  );
}

function wantsMemoryPersistence(enabledPluginIds: ReadonlySet<string>): boolean {
  return enabledPluginIds.has(MEMORY_PERSISTENCE_PLUGIN_ID);
}

export interface CreateDiagramEngineOptions {
  /** IndexedDB name used when the IndexedDB persistence plugin is enabled. */
  readonly dbName?: string;
  /** Plugins to register (persistence plugin ids are mutually exclusive). */
  readonly enabledPluginIds: ReadonlySet<string>;
  /** Core canvas tools (select, pan, move, resize). Default true. */
  readonly registerBuiltinTools?: boolean;
  /** Bind React selection-tool panels (editor chrome). Default false. */
  readonly installSelectionToolUi?: boolean;
}

/** True when a persistence plugin registered a {@link PersistencePort} on the engine. */
export function isPersistencePluginLive(engine: DiagramEngine): boolean {
  return engine.isPersistencePluginRegistered();
}

/**
 * Build a DiagramEngine with an explicit plugin set.
 *
 * With no persistence plugin: noop {@link PersistencePort} (in-memory only, no library I/O).
 * With `persistence-indexeddb` or `persistence-memory`: that plugin owns the port.
 */
export function createDiagramEngine(options: CreateDiagramEngineOptions): DiagramEngine {
  const registerBuiltinTools = options.registerBuiltinTools ?? true;
  const pluginHost = new PluginHost({ registerBuiltinTools });

  const wantsIndexedDb = wantsIndexedDbPersistence(options.enabledPluginIds);
  const wantsMemory = wantsMemoryPersistence(options.enabledPluginIds);
  if (wantsIndexedDb && wantsMemory) {
    throw new Error(
      "[drwr] createDiagramEngine: enable only one persistence plugin (indexeddb or memory)",
    );
  }
  const wantsPersistence = wantsIndexedDb || wantsMemory;

  const templateCatalog = wantsPersistence
    ? new LocalTemplateCatalogStore(
        options.dbName !== undefined ? { dbName: options.dbName } : {},
      )
    : null;

  const engine = new DiagramEngine({
    pluginHost,
    ...(templateCatalog !== null ? { templateCatalog } : {}),
    ...(wantsPersistence
      ? wantsMemory
        ? {
            document: createEmptyDocument({ name: "Untitled" }),
            enableAutosave: false,
          }
        : {}
      : { document: createEmptyDocument({ name: "In-memory" }), enableAutosave: false }),
  });

  if (wantsIndexedDb) {
    engine.registerPlugin(
      indexedDbPersistencePlugin(
        options.dbName !== undefined ? { dbName: options.dbName } : {},
      ),
    );
  } else if (wantsMemory) {
    engine.registerPlugin(memoryPersistencePlugin());
  }

  for (const entry of DIAGRAM_PLUGINS) {
    if (options.enabledPluginIds.has(entry.id)) {
      engine.registerPlugin(entry.plugin);
    }
  }

  if (options.enabledPluginIds.has(SELECTION_GROUPS_PLUGIN_ID)) {
    registerSelectionGroupsFileMenuOverlays(engine.pluginHost);
  }

  if (options.installSelectionToolUi === true) {
    installSelectionToolUi(
      engine.pluginHost.selectionToolUiRegistry,
      engine.pluginHost.toolRegistry,
    );
  }

  return engine;
}

/** Production bootstrap: every product plugin + selection UI. */
export function createPersistedDiagramEngine(dbName?: string): DiagramEngine {
  return createDiagramEngine({
    ...(dbName !== undefined ? { dbName } : {}),
    enabledPluginIds: new Set(ALL_PRODUCT_PLUGIN_IDS),
    registerBuiltinTools: true,
    installSelectionToolUi: true,
  });
}