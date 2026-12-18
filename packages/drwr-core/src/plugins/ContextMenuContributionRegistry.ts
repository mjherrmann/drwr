/**
 * React-free context-menu contribution registry — plugins resolve action items
 * for shell menus (document tab, shape, template tile, palette group, colour swatch).
 *
 * Contributions are **menu-scoped**: each registration must name the specific
 * {@link ContextMenuId} values it applies to. Items never appear on other menus.
 */

import type { IDiagramEngine } from "../engine/types";

/**
 * Stable menu ids the shell hosts. Add a new id here when introducing a
 * context-menu surface; hosts must call `resolve` for that id.
 */
export type ContextMenuId =
  | "documentTab"
  | "shape"
  | "templateTile"
  | "paletteGroup"
  | "colorSwatch";

/** Non-empty list of menu ids a contribution targets. */
export type ContextMenuIdList = readonly [ContextMenuId, ...ContextMenuId[]];

/**
 * Host context passed when resolving items for an open menu.
 *
 * `target` is menu-specific (opaque in core). Shell hosts document the shape:
 * - `documentTab` → `{ documentId: DocumentId; sessionId?: string }`
 * - `shape` → `{ kind: "node" | "connector"; nodeId? | connectorId?; selection }`
 * - `templateTile` → `{ templateId; customGroupId }`
 * - `paletteGroup` → `{ groupId }`
 * - `colorSwatch` → `{ color; index }`
 */
export interface ContextMenuHostContext {
  readonly menu: ContextMenuId;
  readonly engine: IDiagramEngine;
  readonly showToast?: (message: string) => void;
  readonly target?: unknown;
}

/** One visible menu action after resolve. */
export interface ResolvedContextMenuItem {
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  run(): void | Promise<void>;
}

/**
 * Plugin contribution for one or more shell context menus.
 *
 * `menus` is required and selects which surfaces show these items — a
 * contribution registered only for `"documentTab"` never appears on `"shape"`,
 * etc. `resolve` may still return `[]` for a given open (e.g. wrong session state).
 */
export interface ContextMenuContribution {
  readonly id: string;
  /**
   * Specific context menus this contribution applies to.
   * Required; must list at least one {@link ContextMenuId}.
   */
  readonly menus: ContextMenuIdList;
  readonly order?: number;
  resolve(ctx: ContextMenuHostContext): readonly ResolvedContextMenuItem[];
}

export interface ContextMenuContributionRegistry {
  register(contribution: ContextMenuContribution): void;
  list(menu: ContextMenuId): readonly ContextMenuContribution[];
  /**
   * Flatten + sort contributions registered for `menu`. Stable order by
   * `order` then contribution id; items keep contribution-local order within
   * each resolve.
   */
  resolve(
    menu: ContextMenuId,
    ctx: Omit<ContextMenuHostContext, "menu">,
  ): readonly ResolvedContextMenuItem[];
  subscribe(listener: () => void): () => void;
}

function assertMenus(contribution: ContextMenuContribution): void {
  if (contribution.menus.length === 0) {
    throw new Error(
      `context menu contribution '${contribution.id}' registration failed: menus must list at least one ContextMenuId`,
    );
  }
}

export class DefaultContextMenuContributionRegistry
  implements ContextMenuContributionRegistry
{
  private readonly byMenu = new Map<ContextMenuId, ContextMenuContribution[]>();
  private readonly listeners = new Set<() => void>();

  register(contribution: ContextMenuContribution): void {
    assertMenus(contribution);
    this.removeById(contribution.id);
    for (const menu of contribution.menus) {
      const existing = this.byMenu.get(menu) ?? [];
      existing.push(contribution);
      existing.sort((a, b) => {
        const orderDiff = (a.order ?? 0) - (b.order ?? 0);
        if (orderDiff !== 0) return orderDiff;
        return a.id.localeCompare(b.id);
      });
      this.byMenu.set(menu, existing);
    }
    this.notify();
  }

  list(menu: ContextMenuId): readonly ContextMenuContribution[] {
    return this.byMenu.get(menu) ?? [];
  }

  resolve(
    menu: ContextMenuId,
    ctx: Omit<ContextMenuHostContext, "menu">,
  ): readonly ResolvedContextMenuItem[] {
    const host: ContextMenuHostContext = { menu, ...ctx };
    const items: ResolvedContextMenuItem[] = [];
    for (const contribution of this.list(menu)) {
      items.push(...contribution.resolve(host));
    }
    return items;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private removeById(id: string): void {
    for (const [menu, entries] of this.byMenu) {
      const filtered = entries.filter((entry) => entry.id !== id);
      if (filtered.length === entries.length) continue;
      if (filtered.length === 0) {
        this.byMenu.delete(menu);
      } else {
        this.byMenu.set(menu, filtered);
      }
    }
  }

  private notify(): void {
    for (const listener of this.listeners) {
      try {
        listener();
      } catch (error: unknown) {
        console.error("[drwr] ContextMenuContributionRegistry listener threw:", error);
      }
    }
  }
}

export function createContextMenuContributionRegistry(): ContextMenuContributionRegistry {
  return new DefaultContextMenuContributionRegistry();
}
