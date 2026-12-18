import type { DiagramPlugin, IDiagramEngine } from "@drwr/core";
import { SELECT_TOOL_ID } from "@drwr/core";

import { createFormatPainterMenuContribution, type ClipboardHolder } from "./contextMenu";
import { createFormatPaintDragTool, FORMAT_PAINT_DRAG_TOOL_ID } from "./formatPaintDragTool";

export const FORMAT_PAINTER_PLUGIN_ID = "plugin-format-painter";

/**
 * Per-engine clipboard holder. Stored in a WeakMap keyed by engine
 * so multiple engines stay isolated.
 */
const holdersByEngine = new WeakMap<IDiagramEngine, ClipboardHolder>();

/** Retrieve the clipboard holder for the given engine (undefined if plugin not installed). */
export function getFormatPainterClipboard(engine: IDiagramEngine): ClipboardHolder | undefined {
  return holdersByEngine.get(engine);
}

/** Format Painter plugin — registers context menu (Copy/Paste Style) and drag tool. */
export const formatPainterPlugin: DiagramPlugin = {
  id: FORMAT_PAINTER_PLUGIN_ID,
  install(ctx): void {
    const clipboardHolder: ClipboardHolder = { current: null };

    // Store reference so UI components can access the clipboard
    holdersByEngine.set(ctx.engine, clipboardHolder);

    ctx.contextMenuRegistry.register(
      createFormatPainterMenuContribution(clipboardHolder),
    );
    ctx.toolRegistry.register(createFormatPaintDragTool(clipboardHolder));

    // --- Exit listeners: Escape + right-click return to select when paint tool active ---
    let exitCleanup: (() => void) | null = null;

    function installExitListeners(): void {
      if (exitCleanup !== null) return;

      const onEscape = (e: KeyboardEvent): void => {
        if (e.key === "Escape") {
          ctx.toolRegistry.setActiveToolId(SELECT_TOOL_ID);
        }
      };

      // Cancel paint mode when user clicks anywhere except:
      // 1. The raw diagram SVG/canvas surface (where styles get applied by the tool)
      // 2. The format painter toggle button itself
      const onPointerDownOutside = (e: PointerEvent): void => {
        if (e.button !== 0) return;
        const target = e.target as HTMLElement | null;
        // Let the format painter toggle button handle its own click
        if (target?.closest('[data-testid="format-painter-btn"]') !== null) return;
        // If click is on the diagram surface (SVG or canvas element directly,
        // not on a floating panel portaled into the host), let the tool apply style
        const inHost = target?.closest(".diagram-host-inner") !== null;
        const inAnyPanel = target?.closest("[data-consume-wheel]") !== null
          || target?.closest(".floating-selection-toolbar-dock") !== null;
        if (inHost && !inAnyPanel) return;
        // Everything else cancels paint mode
        ctx.toolRegistry.setActiveToolId(SELECT_TOOL_ID);
      };

      window.addEventListener("keydown", onEscape);
      window.addEventListener("pointerdown", onPointerDownOutside, true);

      exitCleanup = () => {
        window.removeEventListener("keydown", onEscape);
        window.removeEventListener("pointerdown", onPointerDownOutside, true);
        exitCleanup = null;
      };
    }

    ctx.engine.eventBus.on("tool:changed", (payload) => {
      if (payload.toolId === FORMAT_PAINT_DRAG_TOOL_ID) {
        installExitListeners();
      } else {
        exitCleanup?.();
        // Clear clipboard when leaving paint mode
        clipboardHolder.current = null;
      }
    });

    // Cancel paint tool when user interacts with any other UI (panels, toolbar)
    // or when selection changes (indicating they clicked a shape in select mode).
    ctx.engine.eventBus.on("selection:changed", () => {
      if (ctx.toolRegistry.getActiveToolId() === FORMAT_PAINT_DRAG_TOOL_ID) {
        // Selection changed means the user clicked something via the select tool
        // dispatching through the interaction controller — but our tool is active,
        // so this shouldn't happen unless something else changed the selection.
        // We intentionally don't cancel here because our own tool changes
        // selection by clicking shapes. Instead we cancel on any pointerdown
        // outside the canvas (panels, toolbar).
      }
    });
  },
};
