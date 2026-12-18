/**
 * Plugin_Host — owns the node/connector/tool registries and installs plugins.
 *
 * Registration gate (design "Registration validation"):
 *   1. Reject a duplicate plugin `id` at install time.
 *   2. Reject a duplicate type `id` (enforced by the registries).
 *   3. Reject an incomplete renderer triad (enforced by the registries).
 *
 * The host needs a Diagram_Engine reference to build the PluginContext passed to
 * `plugin.install`; the engine attaches itself via {@link PluginHost.attachEngine}
 * during construction, before any plugin is installed.
 */

import type { IDiagramEngine } from "../engine/types";
import { DefaultConnectorRegistry } from "./ConnectorRegistry";
import { DefaultNodeRegistry } from "./NodeRegistry";
import {
  DefaultContextMenuContributionRegistry,
  type ContextMenuContributionRegistry,
} from "./ContextMenuContributionRegistry";
import {
  DefaultSelectionToolUiRegistry,
  type SelectionToolUiRegistry,
} from "./SelectionToolUiRegistry";
import { DefaultToolRegistry } from "./ToolRegistry";
import {
  DefaultFileMenuContributionRegistry,
  type FileMenuContributionRegistry,
} from "./FileMenuContributionRegistry";
import {
  DefaultUiContributionRegistry,
  type UiContributionRegistry,
} from "./UiContributionRegistry";
import { panTool, selectTool } from "./builtinTools";
import { createMarqueeSelectTool } from "../tools/MarqueeSelectTool";
import { createMoveNodeTool } from "../tools/MoveNodeTool";
import { createResizeHandleTool } from "../tools/ResizeHandleTool";
import { createRotationHandleTool } from "../tools/RotationHandleTool";
import { createMarqueeOverlayRenderer } from "../overlay/marqueeOverlay";
import { createSelectionOverlayRenderer } from "../overlay/selectionOverlay";
import type {
  ConnectOverlayRenderer,
  ConnectorRegistry,
  DiagramPlugin,
  NodeRegistry,
  PaletteItem,
  PluginContext,
  SelectionOverlayRenderer,
  ToolRegistry,
} from "./types";

export interface PluginHostOptions {
  readonly nodeRegistry?: NodeRegistry;
  readonly connectorRegistry?: ConnectorRegistry;
  readonly toolRegistry?: ToolRegistry;
  readonly uiRegistry?: UiContributionRegistry;
  readonly selectionToolUiRegistry?: SelectionToolUiRegistry;
  readonly contextMenuRegistry?: ContextMenuContributionRegistry;
  readonly fileMenuRegistry?: FileMenuContributionRegistry;
  /** Register the built-in `select` / `pan` tools on construction (default true). */
  readonly registerBuiltinTools?: boolean;
}

export class PluginHost {
  readonly nodeRegistry: NodeRegistry;
  readonly connectorRegistry: ConnectorRegistry;
  readonly toolRegistry: ToolRegistry;
  readonly uiRegistry: UiContributionRegistry;
  readonly selectionToolUiRegistry: SelectionToolUiRegistry;
  readonly contextMenuRegistry: ContextMenuContributionRegistry;
  readonly fileMenuRegistry: FileMenuContributionRegistry;

  private readonly installedPluginIds = new Set<string>();
  private readonly selectionOverlayRenderers: SelectionOverlayRenderer[] = [];
  private readonly connectOverlayRenderers: ConnectOverlayRenderer[] = [];
  private readonly extraPaletteItems: PaletteItem[] = [];
  private engine: IDiagramEngine | null = null;

  constructor(options: PluginHostOptions = {}) {
    this.nodeRegistry = options.nodeRegistry ?? new DefaultNodeRegistry();
    this.connectorRegistry = options.connectorRegistry ?? new DefaultConnectorRegistry();
    this.toolRegistry = options.toolRegistry ?? new DefaultToolRegistry();
    this.uiRegistry = options.uiRegistry ?? new DefaultUiContributionRegistry();
    this.selectionToolUiRegistry =
      options.selectionToolUiRegistry ?? new DefaultSelectionToolUiRegistry();
    this.contextMenuRegistry =
      options.contextMenuRegistry ?? new DefaultContextMenuContributionRegistry();
    this.fileMenuRegistry =
      options.fileMenuRegistry ?? new DefaultFileMenuContributionRegistry();
    if (options.registerBuiltinTools ?? true) {
      this.registerBuiltinTools();
    }
  }

  /** Attach the engine used to build PluginContext. Called once by the engine. */
  attachEngine(engine: IDiagramEngine): void {
    this.engine = engine;
    if (this.toolRegistry instanceof DefaultToolRegistry) {
      this.toolRegistry.attachEventBus(engine.eventBus);
    }
  }

  registerBuiltinTools(): void {
    this.toolRegistry.register(selectTool);
    this.toolRegistry.register(createMarqueeSelectTool());
    this.toolRegistry.register(createMoveNodeTool());
    this.toolRegistry.register(createResizeHandleTool());
    this.toolRegistry.register(createRotationHandleTool());
    this.toolRegistry.register(panTool);
    this.selectionOverlayRenderers.push(createSelectionOverlayRenderer());
    this.selectionOverlayRenderers.push(createMarqueeOverlayRenderer());
  }

  register(plugin: DiagramPlugin): void {
    if (this.installedPluginIds.has(plugin.id)) {
      throw new Error(
        `plugin '${plugin.id}' registration failed: a plugin with this id is already installed`,
      );
    }
    if (this.engine === null) {
      throw new Error(
        `plugin '${plugin.id}' registration failed: no engine is attached to the PluginHost; construct it through DiagramEngine before installing plugins`,
      );
    }
    const context: PluginContext = {
      nodeRegistry: this.nodeRegistry,
      connectorRegistry: this.connectorRegistry,
      toolRegistry: this.toolRegistry,
      uiRegistry: this.uiRegistry,
      selectionToolUiRegistry: this.selectionToolUiRegistry,
      contextMenuRegistry: this.contextMenuRegistry,
      fileMenuRegistry: this.fileMenuRegistry,
      engine: this.engine,
      registerSelectionOverlay: (renderer) => {
        this.selectionOverlayRenderers.push(renderer);
      },
      registerConnectOverlay: (renderer) => {
        this.connectOverlayRenderers.push(renderer);
      },
      registerPaletteItem: (item) => {
        this.extraPaletteItems.push(item);
      },
    };
    plugin.install(context);
    this.installedPluginIds.add(plugin.id);
  }

  getSelectionOverlayRenderers(): readonly SelectionOverlayRenderer[] {
    return this.selectionOverlayRenderers;
  }

  getConnectOverlayRenderers(): readonly ConnectOverlayRenderer[] {
    return this.connectOverlayRenderers;
  }

  /** Node registry palette items plus plugin-registered extras (e.g. Line). */
  getPaletteItems(): readonly PaletteItem[] {
    return [...this.nodeRegistry.getPaletteItems(), ...this.extraPaletteItems];
  }

  hasPlugin(pluginId: string): boolean {
    return this.installedPluginIds.has(pluginId);
  }
}
