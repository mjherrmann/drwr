/**
 * React-free File menu contribution registry — plugins register export/import
 * actions for the top-bar File dropdown.
 */

import type { IDiagramEngine } from "../engine/types";

export type FileMenuSectionId = "primary" | "export" | "import";

/**
 * Host context for resolving File menu items. Shell supplies bridges for
 * download, document activation, overlays, and optional UI state.
 */
export interface FileMenuHostContext {
  readonly engine: IDiagramEngine;
  readonly documentName: string;
  readonly closeMenu: () => void;
  readonly showToast: (message: string) => void;
  /** Open a registered `fileMenu.overlay` contribution by id. */
  readonly openOverlay: (overlayId: string) => void;
  /** Trigger a hidden file picker; resolves when the user picks or cancels. */
  readonly pickTextFile: (accept: string) => Promise<File | null>;
  readonly hasExportableTemplates: boolean;
  readonly buildExportFilename: (documentName: string, extension: string) => string;
  readonly downloadText: (text: string, filename: string, mimeType: string) => void;
  readonly openLibraryDialog: () => void | Promise<void>;
  /** Shell side-effects after `engine.importDocument` succeeds (tabs, last-doc pointer, hooks). */
  readonly afterDiagramImport: () => void | Promise<void>;
}

export interface ResolvedFileMenuActionItem {
  readonly kind: "action";
  readonly id: string;
  readonly label: string;
  readonly disabled?: boolean;
  readonly title?: string;
  readonly testId?: string;
  run(): void | Promise<void>;
}

export interface ResolvedFileMenuFileImportItem {
  readonly kind: "fileImport";
  readonly id: string;
  readonly label: string;
  readonly accept: string;
  readonly testId?: string;
  onFile(file: File): void | Promise<void>;
}

export type ResolvedFileMenuItem =
  | ResolvedFileMenuActionItem
  | ResolvedFileMenuFileImportItem;

export interface FileMenuContribution {
  readonly id: string;
  readonly section: FileMenuSectionId;
  readonly order?: number;
  readonly separatorBefore?: boolean;
  resolve(ctx: FileMenuHostContext): readonly ResolvedFileMenuItem[];
}

export interface FileMenuSectionGroup {
  readonly section: FileMenuSectionId;
  readonly separatorBefore: boolean;
  readonly items: readonly ResolvedFileMenuItem[];
}

export interface FileMenuContributionRegistry {
  register(contribution: FileMenuContribution): void;
  list(): readonly FileMenuContribution[];
  resolve(ctx: FileMenuHostContext): readonly FileMenuSectionGroup[];
  subscribe(listener: () => void): () => void;
}

const SECTION_ORDER: Record<FileMenuSectionId, number> = {
  primary: 0,
  export: 1,
  import: 2,
};

export class DefaultFileMenuContributionRegistry
  implements FileMenuContributionRegistry
{
  private readonly contributions: FileMenuContribution[] = [];
  private readonly listeners = new Set<() => void>();

  register(contribution: FileMenuContribution): void {
    const without = this.contributions.filter((entry) => entry.id !== contribution.id);
    without.push(contribution);
    without.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
    this.contributions.length = 0;
    this.contributions.push(...without);
    this.notify();
  }

  list(): readonly FileMenuContribution[] {
    return this.contributions;
  }

  resolve(ctx: FileMenuHostContext): readonly FileMenuSectionGroup[] {
    const bySection = new Map<FileMenuSectionId, FileMenuSectionGroup>();

    for (const contribution of this.contributions) {
      const items = contribution.resolve(ctx);
      if (items.length === 0) {
        continue;
      }
      const existing = bySection.get(contribution.section);
      if (existing === undefined) {
        bySection.set(contribution.section, {
          section: contribution.section,
          separatorBefore: contribution.separatorBefore === true,
          items,
        });
      } else {
        bySection.set(contribution.section, {
          section: contribution.section,
          separatorBefore: existing.separatorBefore || contribution.separatorBefore === true,
          items: [...existing.items, ...items],
        });
      }
    }

    return [...bySection.values()].sort(
      (a, b) => SECTION_ORDER[a.section] - SECTION_ORDER[b.section],
    );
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
        console.error("[drwr] FileMenuContributionRegistry listener threw:", error);
      }
    }
  }
}

export function createFileMenuContributionRegistry(): FileMenuContributionRegistry {
  return new DefaultFileMenuContributionRegistry();
}