/**
 * Coordinates movable floating property panels: overlap packing, peer stacks,
 * and a shared snap guide while dragging.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  savePanelLayout,
  separateOverlappingPanels,
  type FloatingPanelLayout,
  type HostSize,
  type PanelSize,
  type PlacedPanel,
  type SnapGuide,
} from "./floatingPanelLayout";
import "./FloatingPanelGroup.css";

type PanelEntry = {
  layout: FloatingPanelLayout;
  size: PanelSize;
  title: string;
  apply: (layout: FloatingPanelLayout) => void;
};

type FloatingPanelGroupApi = {
  readonly register: (
    panelId: string,
    layout: FloatingPanelLayout,
    size: PanelSize,
    title: string,
    apply: (layout: FloatingPanelLayout) => void,
  ) => void;
  readonly unregister: (panelId: string) => void;
  readonly reportSize: (panelId: string, size: PanelSize) => void;
  readonly commitLayout: (
    panelId: string,
    layout: FloatingPanelLayout,
    size: PanelSize,
    options?: { readonly separate?: boolean; readonly persist?: boolean },
  ) => void;
  /** Live drag update: move panel + reflow stack children without forcing overlap pass. */
  readonly previewLayout: (
    panelId: string,
    layout: FloatingPanelLayout,
    size: PanelSize,
  ) => void;
  readonly listPeers: (exceptId: string) => PlacedPanel[];
  readonly peerTitles: () => Readonly<Record<string, string>>;
  readonly setSnapGuide: (guide: SnapGuide | null) => void;
  readonly resolveOverlaps: (anchoredId?: string) => void;
};

const FloatingPanelGroupContext = createContext<FloatingPanelGroupApi | null>(null);

export function useFloatingPanelGroup(): FloatingPanelGroupApi | null {
  return useContext(FloatingPanelGroupContext);
}

export type FloatingPanelGroupProps = {
  readonly hostSize: HostSize;
  readonly children: ReactNode;
};

export function FloatingPanelGroup({
  hostSize,
  children,
}: FloatingPanelGroupProps): React.ReactElement {
  const panelsRef = useRef<Map<string, PanelEntry>>(new Map());
  const hostSizeRef = useRef(hostSize);
  hostSizeRef.current = hostSize;
  const [snapGuide, setSnapGuideState] = useState<SnapGuide | null>(null);

  const applySeparated = useCallback((separated: readonly PlacedPanel[]): void => {
    for (const panel of separated) {
      const entry = panelsRef.current.get(panel.id);
      if (entry === undefined) continue;
      const prev = entry.layout;
      if (
        prev.x === panel.layout.x &&
        prev.y === panel.layout.y &&
        prev.wall === panel.layout.wall &&
        prev.collapsed === panel.layout.collapsed &&
        prev.rightInset === panel.layout.rightInset &&
        stackEqual(prev.stack, panel.layout.stack)
      ) {
        continue;
      }
      entry.layout = panel.layout;
      entry.size = panel.size;
      savePanelLayout(panel.id, panel.layout);
      entry.apply(panel.layout);
    }
  }, []);

  const resolveOverlaps = useCallback((anchoredId?: string): void => {
    const placed: PlacedPanel[] = [...panelsRef.current.entries()].map(([id, entry]) => ({
      id,
      layout: entry.layout,
      size: entry.size,
    }));
    if (placed.length === 0) return;
    const separated = separateOverlappingPanels(
      placed,
      hostSizeRef.current,
      anchoredId === undefined ? {} : { anchoredId },
    );
    applySeparated(separated);
  }, [applySeparated]);

  useEffect(() => {
    queueMicrotask(() => resolveOverlaps());
  }, [hostSize.width, hostSize.height, resolveOverlaps]);

  const register = useCallback(
    (
      panelId: string,
      layout: FloatingPanelLayout,
      size: PanelSize,
      title: string,
      apply: (layout: FloatingPanelLayout) => void,
    ): void => {
      panelsRef.current.set(panelId, { layout, size, title, apply });
      queueMicrotask(() => resolveOverlaps());
    },
    [resolveOverlaps],
  );

  const unregister = useCallback((panelId: string): void => {
    panelsRef.current.delete(panelId);
  }, []);

  const reportSize = useCallback(
    (panelId: string, size: PanelSize): void => {
      const entry = panelsRef.current.get(panelId);
      if (entry === undefined) return;
      if (entry.size.width === size.width && entry.size.height === size.height) return;
      entry.size = size;
      // Size change (collapse/expand) must reflow stacked children.
      queueMicrotask(() => resolveOverlaps(panelId));
    },
    [resolveOverlaps],
  );

  const commitLayout = useCallback(
    (
      panelId: string,
      layout: FloatingPanelLayout,
      size: PanelSize,
      options?: { readonly separate?: boolean; readonly persist?: boolean },
    ): void => {
      const entry = panelsRef.current.get(panelId);
      if (entry !== undefined) {
        entry.layout = layout;
        entry.size = size;
      }
      if (options?.persist !== false) {
        savePanelLayout(panelId, layout);
      }
      if (options?.separate !== false) {
        resolveOverlaps(panelId);
      }
    },
    [resolveOverlaps],
  );

  const previewLayout = useCallback(
    (panelId: string, layout: FloatingPanelLayout, size: PanelSize): void => {
      const entry = panelsRef.current.get(panelId);
      if (entry === undefined) return;
      entry.layout = layout;
      entry.size = size;
      // Reflow descendants without rewriting the dragged panel via separation.
      const placed: PlacedPanel[] = [...panelsRef.current.entries()].map(([id, e]) => ({
        id,
        layout: e.layout,
        size: e.size,
      }));
      const separated = separateOverlappingPanels(placed, hostSizeRef.current, {
        anchoredId: panelId,
      });
      for (const panel of separated) {
        if (panel.id === panelId) continue;
        const child = panelsRef.current.get(panel.id);
        if (child === undefined) continue;
        if (
          child.layout.x === panel.layout.x &&
          child.layout.y === panel.layout.y &&
          stackEqual(child.layout.stack, panel.layout.stack)
        ) {
          continue;
        }
        child.layout = panel.layout;
        child.apply(panel.layout);
      }
    },
    [],
  );

  const listPeers = useCallback((exceptId: string): PlacedPanel[] => {
    return [...panelsRef.current.entries()]
      .filter(([id]) => id !== exceptId)
      .map(([id, entry]) => ({
        id,
        layout: entry.layout,
        size: entry.size,
      }));
  }, []);

  const peerTitles = useCallback((): Readonly<Record<string, string>> => {
    const titles: Record<string, string> = {};
    for (const [id, entry] of panelsRef.current) {
      titles[id] = entry.title;
    }
    return titles;
  }, []);

  const setSnapGuide = useCallback((guide: SnapGuide | null): void => {
    setSnapGuideState(guide);
  }, []);

  const api = useMemo<FloatingPanelGroupApi>(
    () => ({
      register,
      unregister,
      reportSize,
      commitLayout,
      previewLayout,
      listPeers,
      peerTitles,
      setSnapGuide,
      resolveOverlaps,
    }),
    [
      register,
      unregister,
      reportSize,
      commitLayout,
      previewLayout,
      listPeers,
      peerTitles,
      setSnapGuide,
      resolveOverlaps,
    ],
  );

  return (
    <FloatingPanelGroupContext.Provider value={api}>
      <div className="floating-panel-group-root">
        {children}
        {snapGuide !== null ? (
          <div
            className={`floating-panel-snap-guide floating-panel-snap-guide--${snapGuide.kind} floating-panel-snap-guide--${snapGuide.orientation}`}
            data-testid="floating-panel-snap-guide"
            data-snap-kind={snapGuide.kind}
            data-snap-orientation={snapGuide.orientation}
            data-snap-label={snapGuide.label}
            aria-hidden="true"
            style={{
              left: snapGuide.x,
              top: snapGuide.y,
              width: snapGuide.width,
              height: snapGuide.height,
            }}
          >
            <span className="floating-panel-snap-guide__label">{snapGuide.label}</span>
          </div>
        ) : null}
      </div>
    </FloatingPanelGroupContext.Provider>
  );
}

function stackEqual(
  a: FloatingPanelLayout["stack"],
  b: FloatingPanelLayout["stack"],
): boolean {
  if (a === null && b === null) return true;
  if (a === null || b === null) return false;
  return a.peerId === b.peerId && a.side === b.side;
}
