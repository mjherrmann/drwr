/**
 * Host-side React-typed facades over core Selection_Tool UI registry bindings.
 * The registry instance lives on PluginHost; this module only types React components.
 */

import type {
  AgreedValue,
  DiagramEngine,
  SelectionApplyMode,
  SelectionState,
  SelectionToolDefinition,
  SelectionToolUiBinding as CoreSelectionToolUiBinding,
  SelectionToolUiRegistry,
} from "@drwr/core";
import { DefaultSelectionToolUiRegistry } from "@drwr/core";
import type { ComponentType } from "react";

export type SelectionToolUiProps = {
  readonly tool: SelectionToolDefinition;
  readonly selection: SelectionState;
  readonly applyMode: SelectionApplyMode | "default";
  /** For Per_Target property tools; omit for action / Selection_As_Unit tools. */
  readonly agreed?: AgreedValue<unknown>;
  readonly engine: DiagramEngine;
};

export type SelectionToolUiBinding = {
  readonly toolId: string;
  readonly PropertiesPanel?: ComponentType<SelectionToolUiProps>;
  readonly FloatingPanel?: ComponentType<SelectionToolUiProps>;
};

export type { SelectionToolUiRegistry };

export {
  DefaultSelectionToolUiRegistry,
  createSelectionToolUiRegistry,
} from "@drwr/core";

/** @deprecated Prefer engine.pluginHost.selectionToolUiRegistry. */
let sharedRegistry: SelectionToolUiRegistry | null = null;

/** @deprecated Prefer engine.pluginHost.selectionToolUiRegistry. */
export function getSharedSelectionToolUiRegistry(): SelectionToolUiRegistry {
  if (sharedRegistry === null) {
    sharedRegistry = new DefaultSelectionToolUiRegistry();
  }
  return sharedRegistry;
}

/** @deprecated Test helper — clears the shared singleton. */
export function resetSharedSelectionToolUiRegistry(): void {
  sharedRegistry = null;
}

/** Cast an opaque core binding to React-typed components for hosts. */
export function asReactSelectionToolBinding(
  binding: CoreSelectionToolUiBinding | undefined,
): SelectionToolUiBinding | undefined {
  if (binding === undefined) return undefined;
  return binding as SelectionToolUiBinding;
}
