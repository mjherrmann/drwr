import { INDEXED_DB_PERSISTENCE_PLUGIN_ID } from "@drwr/plugin-persistence-indexeddb";
import { MEMORY_PERSISTENCE_PLUGIN_ID } from "@drwr/plugin-persistence-memory";
import { CONNECTORS_PLUGIN_ID } from "@drwr/plugin-connectors";
import { EXPORT_DRAWIO_PLUGIN_ID } from "@drwr/plugin-export-drawio";
import { EXPORT_IMAGE_PLUGIN_ID } from "@drwr/plugin-export-image";
import { EXPORT_JSON_PLUGIN_ID } from "@drwr/plugin-export-json";
import { FORMAT_PAINTER_PLUGIN_ID } from "@drwr/plugin-format-painter";
import { SELECTION_ALIGN_PLUGIN_ID } from "@drwr/plugin-selection-align";
import { SELECTION_GROUPS_PLUGIN_ID } from "@drwr/plugin-selection-groups";
import { BASIC_SHAPES_PLUGIN_ID } from "@drwr/plugin-shapes-basic";
import { CONTENT_SHAPES_PLUGIN_ID } from "@drwr/plugin-shapes-content";
import { FRAME_SHAPES_PLUGIN_ID } from "@drwr/plugin-shapes-frame";

export interface PluginCatalogEntry {
  readonly id: string;
  readonly label: string;
  readonly summary: string;
  /** What shows up in registries when this plugin is on. */
  readonly attaches: string;
  readonly dependsOn?: readonly string[];
}

/** Human-oriented catalog for the plugin lab UI (ids match DiagramPlugin.id). */
export const PLUGIN_CATALOG: readonly PluginCatalogEntry[] = [
  {
    id: INDEXED_DB_PERSISTENCE_PLUGIN_ID,
    label: "Persistence (IndexedDB)",
    summary:
      "Browser local library via IndexedDB. Mutually exclusive with in-memory persistence.",
    attaches:
      "Registers indexedDbPersistencePlugin → PersistencePort (autosave, tabs, library).",
  },
  {
    id: MEMORY_PERSISTENCE_PLUGIN_ID,
    label: "Persistence (in-memory)",
    summary:
      "Multi-tab in RAM only — PersistencePort without IndexedDB. For tests and plugin lab.",
    attaches: "Registers memoryPersistencePlugin → PersistencePort (no disk).",
  },
  {
    id: BASIC_SHAPES_PLUGIN_ID,
    label: "Basic shapes",
    summary: "Rectangle, ellipse, diamond, and other geometric nodes.",
    attaches: "NodeRegistry types + palette tiles; basic shape selection tools.",
    dependsOn: [],
  },
  {
    id: CONTENT_SHAPES_PLUGIN_ID,
    label: "Content shapes",
    summary: "Image and code-block node types.",
    attaches: "NodeRegistry (image, code-block); document:loaded payload hydrate.",
    dependsOn: [],
  },
  {
    id: FRAME_SHAPES_PLUGIN_ID,
    label: "Frame shapes",
    summary: "Section / frame containers.",
    attaches: "NodeRegistry frame type; frame-aware move behavior in core tools.",
    dependsOn: [BASIC_SHAPES_PLUGIN_ID],
  },
  {
    id: CONNECTORS_PLUGIN_ID,
    label: "Connectors",
    summary: "Lines between nodes, connection tool, waypoints.",
    attaches:
      "ConnectorRegistry; ConnectionTool, Line tool, connect overlays; connector selection tools.",
    dependsOn: [BASIC_SHAPES_PLUGIN_ID],
  },
  {
    id: SELECTION_GROUPS_PLUGIN_ID,
    label: "Selection grouping",
    summary: "Group / ungroup, templates, save-as-template metadata.",
    attaches: "SelectionTool group-tools (floating panel); template palette hooks.",
    dependsOn: [BASIC_SHAPES_PLUGIN_ID],
  },
  {
    id: SELECTION_ALIGN_PLUGIN_ID,
    label: "Selection alignment",
    summary: "Align and distribute multi-selection (and connector side groups).",
    attaches: "SelectionTool align-distribute (floating panel).",
    dependsOn: [BASIC_SHAPES_PLUGIN_ID],
  },
  {
    id: FORMAT_PAINTER_PLUGIN_ID,
    label: "Format painter",
    summary: "Copy/paste style via context menu and drag tool.",
    attaches: "ContextMenuRegistry + FormatPaintDragTool on ToolRegistry.",
    dependsOn: [BASIC_SHAPES_PLUGIN_ID],
  },
  {
    id: EXPORT_JSON_PLUGIN_ID,
    label: "Export JSON",
    summary: "Import/export .drwr.json via the File menu.",
    attaches: "FileMenuContributionRegistry",
    dependsOn: [],
  },
  {
    id: EXPORT_DRAWIO_PLUGIN_ID,
    label: "Export Draw.io",
    summary: "Export draw.io XML via the File menu.",
    attaches: "FileMenuContributionRegistry + exportToDrawio converter.",
    dependsOn: [],
  },
  {
    id: EXPORT_IMAGE_PLUGIN_ID,
    label: "Export image",
    summary: "PNG/JPEG/WebP/SVG export dialog via the File menu.",
    attaches: "FileMenuContributionRegistry + fileMenu.overlay UI.",
    dependsOn: [],
  },
];

export function catalogEntryForId(id: string): PluginCatalogEntry | undefined {
  return PLUGIN_CATALOG.find((entry) => entry.id === id);
}