/**
 * Registry of canvas tools plus the active-tool selector.
 *
 * Rejects duplicate tool ids. The active tool defaults to the first registered
 * tool (the built-in `select` tool in practice) until changed.
 *
 * Selection / default tools live on a parallel map keyed by `toolId`.
 */

import type { IDiagramEventBus } from "../events";
import type { CanvasTool, SelectionToolDefinition, ToolRegistry } from "./types";

function validateSelectionTool(tool: SelectionToolDefinition): void {
  if (tool.label.trim().length === 0) {
    throw new Error(
      `selection tool '${tool.toolId}' registration failed: label must be non-empty`,
    );
  }
  if (tool.surfaces.length === 0) {
    throw new Error(
      `selection tool '${tool.toolId}' registration failed: surfaces must be non-empty`,
    );
  }
  if (tool.surfaces.includes("canvasTool") && (tool.canvasToolId === undefined || tool.canvasToolId.length === 0)) {
    throw new Error(
      `selection tool '${tool.toolId}' registration failed: canvasTool surface requires canvasToolId`,
    );
  }
  if (tool.isDefaultTool) {
    if (tool.applyMode !== undefined) {
      throw new Error(
        `selection tool '${tool.toolId}' registration failed: default tools must not set a selection-executing applyMode`,
      );
    }
    return;
  }
  if (tool.applyMode === undefined) {
    throw new Error(
      `selection tool '${tool.toolId}' registration failed: non-default tools require applyMode`,
    );
  }
  if (tool.applicability === undefined) {
    throw new Error(
      `selection tool '${tool.toolId}' registration failed: non-default tools require applicability`,
    );
  }
}

export class DefaultToolRegistry implements ToolRegistry {
  private readonly tools = new Map<string, CanvasTool>();
  private readonly selectionTools = new Map<string, SelectionToolDefinition>();
  private activeToolId: string | null = null;
  private eventBus: IDiagramEventBus | null = null;

  /**
   * Attach the diagram event bus so that active-tool changes emit `tool:changed`.
   * Called once by {@link PluginHost.attachEngine}.
   */
  attachEventBus(bus: IDiagramEventBus): void {
    this.eventBus = bus;
  }

  register(tool: CanvasTool): void {
    if (this.tools.has(tool.id)) {
      throw new Error(
        `tool '${tool.id}' registration failed: a tool with this id is already registered`,
      );
    }
    this.tools.set(tool.id, tool);
    if (this.activeToolId === null) {
      this.activeToolId = tool.id;
    }
  }

  get(toolId: string): CanvasTool | undefined {
    return this.tools.get(toolId);
  }

  has(toolId: string): boolean {
    return this.tools.has(toolId);
  }

  getActiveToolId(): string {
    if (this.activeToolId === null) {
      throw new Error("getActiveToolId failed: no tools are registered");
    }
    return this.activeToolId;
  }

  tryGetActiveToolId(): string | null {
    return this.activeToolId;
  }

  setActiveToolId(toolId: string): void {
    if (!this.tools.has(toolId)) {
      throw new Error(
        `setActiveToolId('${toolId}') failed: no tool with this id is registered`,
      );
    }
    if (this.activeToolId === toolId) return;
    this.activeToolId = toolId;
    this.eventBus?.emit("tool:changed", { toolId });
  }

  registerSelectionTool(tool: SelectionToolDefinition): void {
    if (this.selectionTools.has(tool.toolId)) {
      throw new Error(
        `selection tool '${tool.toolId}' registration failed: a tool with this id is already registered`,
      );
    }
    validateSelectionTool(tool);
    this.selectionTools.set(tool.toolId, tool);
  }

  getSelectionTool(toolId: string): SelectionToolDefinition | undefined {
    return this.selectionTools.get(toolId);
  }

  hasSelectionTool(toolId: string): boolean {
    return this.selectionTools.has(toolId);
  }

  listSelectionTools(): readonly SelectionToolDefinition[] {
    return [...this.selectionTools.values()].filter((tool) => !tool.isDefaultTool);
  }

  listDefaultTools(): readonly SelectionToolDefinition[] {
    return [...this.selectionTools.values()].filter((tool) => tool.isDefaultTool);
  }
}
