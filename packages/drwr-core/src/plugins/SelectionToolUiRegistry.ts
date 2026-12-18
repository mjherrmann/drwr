/**
 * Selection_Tool / Default_Tool UI bindings — React-free (opaque components).
 * Shell hosts cast `PropertiesPanel` / `FloatingPanel` to React component types.
 */

import type { UiComponent } from "./UiContributionRegistry";

export interface SelectionToolUiBinding {
  readonly toolId: string;
  readonly PropertiesPanel?: UiComponent;
  readonly FloatingPanel?: UiComponent;
}

export interface SelectionToolUiRegistry {
  register(binding: SelectionToolUiBinding): void;
  get(toolId: string): SelectionToolUiBinding | undefined;
  subscribe(listener: () => void): () => void;
}

export class DefaultSelectionToolUiRegistry implements SelectionToolUiRegistry {
  private readonly bindings = new Map<string, SelectionToolUiBinding>();
  private readonly listeners = new Set<() => void>();

  register(binding: SelectionToolUiBinding): void {
    this.bindings.set(binding.toolId, binding);
    this.notify();
  }

  get(toolId: string): SelectionToolUiBinding | undefined {
    return this.bindings.get(toolId);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error: unknown) {
        console.error("[drwr] SelectionToolUiRegistry listener threw:", error);
      }
    }
  }
}

export function createSelectionToolUiRegistry(): SelectionToolUiRegistry {
  return new DefaultSelectionToolUiRegistry();
}
