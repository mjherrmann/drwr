/**
 * React-free UI contribution registry — stores opaque components for shell hosts to cast.
 */

export type UiSlotId =
  | "topBar.actions"
  | "topBar.center"
  | "topBar.meta"
  | "documentTabs.trailing"
  | "settings.section"
  | "canvas.chrome"
  | "canvas.overlay"
  | "fileMenu.overlay";

/** Opaque UI component — hosts cast to `React.ComponentType<P>`. */
export type UiComponent = unknown;

export interface UiContribution {
  readonly id: string;
  readonly slot: UiSlotId;
  readonly order?: number;
  readonly component: UiComponent;
}

export interface UiContributionRegistry {
  register(contribution: UiContribution): void;
  list(slot: UiSlotId): readonly UiContribution[];
  subscribe(listener: () => void): () => void;
}

export class DefaultUiContributionRegistry implements UiContributionRegistry {
  private readonly bySlot = new Map<UiSlotId, UiContribution[]>();
  private readonly listeners = new Set<() => void>();

  register(contribution: UiContribution): void {
    const existing = this.bySlot.get(contribution.slot) ?? [];
    const withoutDup = existing.filter((entry) => entry.id !== contribution.id);
    withoutDup.push(contribution);
    withoutDup.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    this.bySlot.set(contribution.slot, withoutDup);
    this.notify();
  }

  list(slot: UiSlotId): readonly UiContribution[] {
    return this.bySlot.get(slot) ?? [];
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
        console.error("[drwr] UiContributionRegistry listener threw:", error);
      }
    }
  }
}

export function createUiContributionRegistry(): UiContributionRegistry {
  return new DefaultUiContributionRegistry();
}
