/**
 * Movable floating property card: drag via chrome / grip, snap to walls and
 * peer top/bottom edges, clamp on-screen, collapse, and stack reflow.
 *
 * Drag uses *native* pointer listeners on the chrome. `useIsolateFromDiagramHost`
 * stops pointer bubble at the panel before it reaches the React root, so React
 * `onPointerDown` / move / up handlers never run for these events.
 */

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  FLOATING_PANEL_WIDTH_PX,
  clampPanelPosition,
  findBestSnap,
  getOrCreateLayout,
  panelSizeForState,
  resolveAttachedLayout,
  savePanelLayout,
  withHorizontalEdgeInset,
  type FloatingPanelLayout,
  type HostSize,
  type PanelSize,
} from "./floatingPanelLayout";
import { useFloatingPanelGroup } from "./FloatingPanelGroup";
import { useIsolateFromDiagramHost } from "./useIsolateFromDiagramHost";
import "./MovableFloatingPanel.css";

export type MovableFloatingPanelProps = {
  readonly panelId: string;
  /** Stack index used only for first-time default placement. */
  readonly stackIndex: number;
  /** When no stored layout, stack this panel below the given peer id. */
  readonly defaultBelowPeerId?: string;
  readonly title: string;
  readonly titleId?: string;
  readonly host: HTMLElement;
  readonly children: ReactNode;
  readonly className?: string;
  readonly "data-category"?: string;
};

export function MovableFloatingPanel({
  panelId,
  stackIndex,
  defaultBelowPeerId,
  title,
  titleId,
  host,
  children,
  className,
  "data-category": dataCategory,
}: MovableFloatingPanelProps): React.ReactElement {
  const group = useFloatingPanelGroup();
  const panelRef = useRef<HTMLElement | null>(null);
  const chromeRef = useRef<HTMLElement | null>(null);
  const [panelEl, setPanelEl] = useState<HTMLElement | null>(null);
  const [hostSize, setHostSize] = useState<HostSize>(() => readHostSize(host));
  const [layout, setLayout] = useState<FloatingPanelLayout>(() =>
    getOrCreateLayout(
      panelId,
      stackIndex,
      readHostSize(host),
      defaultBelowPeerId === undefined ? {} : { defaultBelowPeerId },
    ),
  );
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const hostSizeRef = useRef(hostSize);
  hostSizeRef.current = hostSize;
  const [expandedSize, setExpandedSize] = useState({
    width: FLOATING_PANEL_WIDTH_PX,
    height: 80,
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    size: PanelSize;
  } | null>(null);

  useIsolateFromDiagramHost(panelEl);

  const setPanelNode = useCallback((node: HTMLElement | null) => {
    panelRef.current = node;
    setPanelEl(node);
  }, []);

  const applyExternalLayout = useCallback((next: FloatingPanelLayout): void => {
    setLayout(next);
  }, []);

  const sizeFor = useCallback(
    (nextLayout: FloatingPanelLayout): PanelSize => {
      return panelSizeForState(
        nextLayout.collapsed,
        nextLayout.wall,
        expandedSize,
        title,
      );
    },
    [expandedSize, title],
  );
  const sizeForRef = useRef(sizeFor);
  sizeForRef.current = sizeFor;

  useEffect(() => {
    const update = (): void => setHostSize(readHostSize(host));
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(host);
    return () => observer.disconnect();
  }, [host]);

  useLayoutEffect(() => {
    const el = panelRef.current;
    if (el === null || layout.collapsed) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setExpandedSize((prev) =>
        prev.width === rect.width && prev.height === rect.height
          ? prev
          : { width: rect.width, height: rect.height },
      );
    }
  }, [layout.collapsed, children, hostSize.width, hostSize.height]);

  useLayoutEffect(() => {
    if (dragRef.current !== null) return;
    const current = layoutRef.current;
    const size = sizeFor(current);
    const next = resolveAttachedLayout(current, size, hostSize);
    if (
      next.x === current.x &&
      next.y === current.y &&
      next.rightInset === current.rightInset
    ) {
      return;
    }
    setLayout(next);
    if (group !== null) {
      // Persist rightInset / wall pins; free-axis clamp must not erase edge inset.
      group.commitLayout(panelId, next, size, { separate: true });
    } else {
      savePanelLayout(panelId, next);
    }
  }, [hostSize, expandedSize, panelId, group, sizeFor]);

  useEffect(() => {
    if (group === null) return;
    const size = sizeFor(layout);
    group.register(panelId, layout, size, title, applyExternalLayout);
    return () => group.unregister(panelId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional mount registration
  }, [group, panelId, applyExternalLayout, title]);

  useEffect(() => {
    if (group === null) return;
    group.reportSize(panelId, sizeFor(layout));
  }, [group, panelId, layout, sizeFor]);

  const commitLayout = useCallback(
    (next: FloatingPanelLayout, separate = true): void => {
      setLayout(next);
      const size = sizeFor(next);
      if (group !== null) {
        group.commitLayout(panelId, next, size, { separate });
        return;
      }
      savePanelLayout(panelId, next);
    },
    [group, panelId, sizeFor],
  );
  const commitLayoutRef = useRef(commitLayout);
  commitLayoutRef.current = commitLayout;
  const groupRef = useRef(group);
  groupRef.current = group;
  const panelIdRef = useRef(panelId);
  panelIdRef.current = panelId;

  function onCollapseToggle(): void {
    const current = layoutRef.current;
    commitLayout({ ...current, collapsed: !current.collapsed });
  }

  // Native drag: must run on chrome *before* panel isolation stopPropagation.
  useLayoutEffect(() => {
    const chrome = chromeRef.current;
    if (chrome === null) return;

    const isCollapseControl = (target: EventTarget | null): boolean => {
      return (
        target instanceof Element &&
        target.closest(".movable-floating-panel__collapse") !== null
      );
    };

    const onPointerDown = (event: PointerEvent): void => {
      if (event.button !== 0) return;
      if (isCollapseControl(event.target)) return;
      event.preventDefault();
      const current = layoutRef.current;
      const size = sizeForRef.current(current);
      // Detach from parent peer so this panel can re-snap; children stay stacked to us.
      const detached: FloatingPanelLayout = {
        ...current,
        stack: null,
      };
      layoutRef.current = detached;
      setLayout(detached);
      dragRef.current = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        originX: detached.x,
        originY: detached.y,
        size,
      };
      const g = groupRef.current;
      if (g !== null) {
        g.commitLayout(panelIdRef.current, detached, size, {
          separate: false,
          persist: false,
        });
      }
      try {
        chrome.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture unsupported / already released.
      }
    };

    const onPointerMove = (event: PointerEvent): void => {
      const drag = dragRef.current;
      if (drag === null || drag.pointerId !== event.pointerId) return;
      const current = layoutRef.current;
      const rawX = drag.originX + (event.clientX - drag.startX);
      const rawY = drag.originY + (event.clientY - drag.startY);
      const host = hostSizeRef.current;
      const clamped = clampPanelPosition(rawX, rawY, drag.size, host);
      const g = groupRef.current;
      const peers = g?.listPeers(panelIdRef.current) ?? [];
      const titles = g?.peerTitles() ?? {};
      const snap = findBestSnap(
        panelIdRef.current,
        clamped.x,
        clamped.y,
        drag.size,
        peers,
        host,
        titles,
      );
      const next: FloatingPanelLayout = {
        ...current,
        x: snap.x,
        y: snap.y,
        wall: null,
        stack: null,
        rightInset: null,
      };
      layoutRef.current = next;
      setLayout(next);
      g?.setSnapGuide(snap.guide);
      g?.previewLayout(panelIdRef.current, next, drag.size);
    };

    const endDrag = (event: PointerEvent): void => {
      const drag = dragRef.current;
      if (drag === null || drag.pointerId !== event.pointerId) return;
      dragRef.current = null;
      try {
        chrome.releasePointerCapture(event.pointerId);
      } catch {
        // Already released.
      }
      const g = groupRef.current;
      g?.setSnapGuide(null);
      const current = layoutRef.current;
      const host = hostSizeRef.current;
      const peers = g?.listPeers(panelIdRef.current) ?? [];
      const titles = g?.peerTitles() ?? {};
      const snap = findBestSnap(
        panelIdRef.current,
        current.x,
        current.y,
        drag.size,
        peers,
        host,
        titles,
      );
      const next: FloatingPanelLayout = withHorizontalEdgeInset(
        {
          x: snap.x,
          y: snap.y,
          wall: snap.wall,
          stack: snap.stack,
          collapsed: current.collapsed,
          rightInset: null,
        },
        drag.size,
        host,
      );
      const wallSize = sizeForRef.current(next);
      commitLayoutRef.current(resolveAttachedLayout(next, wallSize, host));
    };

    chrome.addEventListener("pointerdown", onPointerDown);
    chrome.addEventListener("pointermove", onPointerMove);
    chrome.addEventListener("pointerup", endDrag);
    chrome.addEventListener("pointercancel", endDrag);
    return () => {
      chrome.removeEventListener("pointerdown", onPointerDown);
      chrome.removeEventListener("pointermove", onPointerMove);
      chrome.removeEventListener("pointerup", endDrag);
      chrome.removeEventListener("pointercancel", endDrag);
    };
  }, [panelEl]);

  const size = sizeFor(layout);
  const wallClass = layout.wall !== null ? `movable-floating-panel--wall-${layout.wall}` : "";
  const collapsedClass = layout.collapsed ? "movable-floating-panel--collapsed" : "";
  const rootClass = [
    "movable-floating-panel",
    "floating-properties-card",
    wallClass,
    collapsedClass,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section
      ref={setPanelNode}
      className={rootClass}
      data-panel-id={panelId}
      data-category={dataCategory}
      data-wall={layout.wall ?? "floating"}
      data-collapsed={layout.collapsed ? "true" : "false"}
      data-stack-peer={layout.stack?.peerId ?? undefined}
      data-stack-side={layout.stack?.side ?? undefined}
      aria-label={title}
      style={{
        left: layout.x,
        top: layout.y,
        width: size.width,
        ...(layout.collapsed ? { height: size.height } : null),
      }}
    >
      <header ref={chromeRef} className="movable-floating-panel__chrome">
        <button
          type="button"
          className="movable-floating-panel__grip"
          aria-label={`Move ${title}`}
          title="Drag to move"
          onKeyDown={(event) => {
            if (event.key === "Enter" || event.key === " ") event.preventDefault();
          }}
        >
          <span className="movable-floating-panel__grip-dots" aria-hidden="true">
            ⠿
          </span>
        </button>
        <h3
          id={titleId}
          className="movable-floating-panel__title floating-properties-card__heading"
        >
          {title}
        </h3>
        <button
          type="button"
          className="movable-floating-panel__collapse"
          aria-expanded={!layout.collapsed}
          aria-label={layout.collapsed ? `Expand ${title}` : `Collapse ${title}`}
          title={layout.collapsed ? "Expand" : "Collapse"}
          onClick={(event) => {
            event.stopPropagation();
            onCollapseToggle();
          }}
        >
          {layout.collapsed ? "▸" : "▾"}
        </button>
      </header>
      {!layout.collapsed ? (
        <div className="movable-floating-panel__body">{children}</div>
      ) : null}
    </section>
  );
}

function readHostSize(host: HTMLElement): HostSize {
  return {
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
  };
}
