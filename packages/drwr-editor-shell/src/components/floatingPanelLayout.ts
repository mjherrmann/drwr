/**
 * Layout math for movable floating property panels: clamp on-canvas,
 * snap to host walls and peer top/bottom edges, stack chains, and persist.
 */

export type FloatingPanelWall = "top" | "right" | "bottom" | "left";

/** This panel’s top/bottom is joined to a peer’s opposite edge. */
export type FloatingPanelStack = {
  readonly peerId: string;
  /** `below` = this panel sits under the peer; `above` = this panel sits over the peer. */
  readonly side: "below" | "above";
};

export type FloatingPanelLayout = {
  readonly x: number;
  readonly y: number;
  readonly wall: FloatingPanelWall | null;
  readonly collapsed: boolean;
  readonly stack: FloatingPanelStack | null;
  /**
   * Top/bottom walls: inset from the host’s right edge to the panel’s right edge.
   * Keeps horizontal placement stable across host width changes.
   */
  readonly rightInset: number | null;
};

export type HostSize = {
  readonly width: number;
  readonly height: number;
};

export type PanelSize = {
  readonly width: number;
  readonly height: number;
};

export type SnapGuide = {
  readonly kind: "wall" | "peer";
  readonly orientation: "horizontal" | "vertical";
  /** Host-local rect for the highlight strip. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly label: string;
};

export const FLOATING_PANEL_WIDTH_PX = 160; // 10rem at 16px
export const FLOATING_PANEL_MARGIN_PX = 12;
export const FLOATING_PANEL_SNAP_PX = 20;
export const FLOATING_PANEL_WALL_TAB_PX = 28;
export const FLOATING_PANEL_STACK_GAP_PX = 8;
/** Default expanded height used only for first-time stack placement. */
export const FLOATING_PANEL_DEFAULT_HEIGHT_PX = 140;
/** Thickness of the on-canvas snap guide strip. */
export const FLOATING_PANEL_SNAP_GUIDE_PX = 1;

const STORAGE_KEY = "drwr.floatingPropertyPanels.v3";

export type PlacedPanel = {
  readonly id: string;
  readonly layout: FloatingPanelLayout;
  readonly size: PanelSize;
};

export function defaultStackedRightLayout(
  index: number,
  host: HostSize,
  panelWidth: number = FLOATING_PANEL_WIDTH_PX,
  panelHeight: number = FLOATING_PANEL_DEFAULT_HEIGHT_PX,
  stack: FloatingPanelStack | null = null,
): FloatingPanelLayout {
  const x = Math.max(
    FLOATING_PANEL_MARGIN_PX,
    host.width - panelWidth - FLOATING_PANEL_MARGIN_PX,
  );
  const y =
    FLOATING_PANEL_MARGIN_PX +
    index * (panelHeight + FLOATING_PANEL_STACK_GAP_PX);
  // Float on the right by default (not wall-attached).
  return { x, y, wall: null, collapsed: false, stack, rightInset: null };
}

export function panelBounds(
  layout: FloatingPanelLayout,
  size: PanelSize,
): { readonly x: number; readonly y: number; readonly width: number; readonly height: number } {
  return { x: layout.x, y: layout.y, width: size.width, height: size.height };
}

export function panelsOverlap(
  a: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  b: { readonly x: number; readonly y: number; readonly width: number; readonly height: number },
  gap: number = FLOATING_PANEL_STACK_GAP_PX,
): boolean {
  return !(
    a.x + a.width + gap <= b.x ||
    b.x + b.width + gap <= a.x ||
    a.y + a.height + gap <= b.y ||
    b.y + b.height + gap <= a.y
  );
}

/** True if attaching `panelId` below/above `peerId` would form a cycle. */
export function wouldCreateStackCycle(
  panels: readonly PlacedPanel[],
  panelId: string,
  peerId: string,
): boolean {
  if (panelId === peerId) return true;
  const byId = new Map(panels.map((p) => [p.id, p]));
  let cursor: string | null = peerId;
  const seen = new Set<string>();
  while (cursor !== null) {
    if (cursor === panelId) return true;
    if (seen.has(cursor)) return true;
    seen.add(cursor);
    const stackPeerId: string | undefined = byId.get(cursor)?.layout.stack?.peerId;
    cursor = stackPeerId === undefined ? null : stackPeerId;
  }
  return false;
}

/**
 * Position every stacked panel from its peer (chains supported). Wall pins still
 * win on their axis. Call after size/collapse changes so children shift with parents.
 */
export function resolveStackedLayouts(
  panels: readonly PlacedPanel[],
  host: HostSize,
): PlacedPanel[] {
  const next = panels.map((panel) => ({
    id: panel.id,
    size: { ...panel.size },
    layout: { ...panel.layout, stack: panel.layout.stack },
  }));
  const byId = new Map(next.map((p) => [p.id, p]));

  for (const panel of next) {
    const stack = panel.layout.stack;
    if (stack !== null && !byId.has(stack.peerId)) {
      panel.layout = { ...panel.layout, stack: null };
    }
    panel.layout = resolveAttachedLayout(panel.layout, panel.size, host);
  }

  for (let iter = 0; iter < next.length + 2; iter += 1) {
    let changed = false;
    for (const panel of next) {
      const stack = panel.layout.stack;
      if (stack === null) continue;
      const peer = byId.get(stack.peerId);
      if (peer === undefined) continue;
      const gap = FLOATING_PANEL_STACK_GAP_PX;
      let x = peer.layout.x;
      let y =
        stack.side === "below"
          ? peer.layout.y + peer.size.height + gap
          : peer.layout.y - panel.size.height - gap;
      // Wall-attached panels keep wall-owned axis; stack owns the other when possible.
      if (panel.layout.wall === "left" || panel.layout.wall === "right") {
        x = panel.layout.x;
      }
      if (panel.layout.wall === "top" || panel.layout.wall === "bottom") {
        y = panel.layout.y;
      }
      const stacked = withHorizontalEdgeInset(
        { ...panel.layout, x, y },
        panel.size,
        host,
      );
      const resolved = resolveAttachedLayout(stacked, panel.size, host);
      if (
        resolved.x !== panel.layout.x ||
        resolved.y !== panel.layout.y ||
        resolved.rightInset !== panel.layout.rightInset
      ) {
        panel.layout = resolved;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return next;
}

/**
 * Push panels apart until none overlap (within gap). `anchoredId` stays put when
 * possible; others yield. Wall-attached panels prefer sliding along that wall.
 * Direct stack partners are left alone (stack resolve owns their gap).
 */
export function separateOverlappingPanels(
  panels: readonly PlacedPanel[],
  host: HostSize,
  options: { readonly anchoredId?: string; readonly gap?: number } = {},
): PlacedPanel[] {
  const gap = options.gap ?? FLOATING_PANEL_STACK_GAP_PX;
  const anchoredId = options.anchoredId;
  const next = panels.map((panel) => ({
    id: panel.id,
    layout: { ...panel.layout },
    size: { ...panel.size },
  }));

  for (let iter = 0; iter < 12; iter += 1) {
    let moved = false;
    for (let i = 0; i < next.length; i += 1) {
      for (let j = i + 1; j < next.length; j += 1) {
        const a = next[i]!;
        const b = next[j]!;
        if (areDirectStackPartners(a, b)) continue;
        if (!panelsOverlap(panelBounds(a.layout, a.size), panelBounds(b.layout, b.size), gap)) {
          continue;
        }
        const moveA = anchoredId !== undefined && b.id === anchoredId;
        const moveB = anchoredId !== undefined && a.id === anchoredId;
        const mover = moveA ? a : moveB ? b : j > i ? b : a;
        const other = mover === a ? b : a;
        const pushed = pushApart(mover, other, host, gap);
        if (
          pushed.layout.x !== mover.layout.x ||
          pushed.layout.y !== mover.layout.y ||
          pushed.layout.wall !== mover.layout.wall
        ) {
          mover.layout = pushed.layout;
          moved = true;
        }
      }
    }
    if (!moved) break;
  }

  return resolveStackedLayouts(
    next.map((panel) => ({
      id: panel.id,
      size: panel.size,
      layout: resolveAttachedLayout(panel.layout, panel.size, host),
    })),
    host,
  );
}

function areDirectStackPartners(a: PlacedPanel, b: PlacedPanel): boolean {
  const aPeer = a.layout.stack?.peerId;
  const bPeer = b.layout.stack?.peerId;
  return aPeer === b.id || bPeer === a.id;
}

function pushApart(
  mover: { layout: FloatingPanelLayout; size: PanelSize },
  other: { layout: FloatingPanelLayout; size: PanelSize },
  host: HostSize,
  gap: number,
): { layout: FloatingPanelLayout } {
  const a = panelBounds(mover.layout, mover.size);
  const b = panelBounds(other.layout, other.size);
  const wall = mover.layout.wall ?? other.layout.wall;
  let x = mover.layout.x;
  let y = mover.layout.y;

  if (wall === "left" || wall === "right") {
    const below = b.y + b.height + gap;
    const above = b.y - a.height - gap;
    const preferBelow = a.y + a.height / 2 >= b.y + b.height / 2;
    y = preferBelow ? below : above;
    if (y < FLOATING_PANEL_MARGIN_PX) y = below;
    if (y + a.height > host.height - FLOATING_PANEL_MARGIN_PX) y = above;
  } else if (wall === "top" || wall === "bottom") {
    const right = b.x + b.width + gap;
    const left = b.x - a.width - gap;
    const preferRight = a.x + a.width / 2 >= b.x + b.width / 2;
    x = preferRight ? right : left;
    if (x < FLOATING_PANEL_MARGIN_PX) x = right;
    if (x + a.width > host.width - FLOATING_PANEL_MARGIN_PX) x = left;
  } else {
    const below = b.y + b.height + gap;
    const right = b.x + b.width + gap;
    if (below + a.height <= host.height - FLOATING_PANEL_MARGIN_PX) {
      y = below;
    } else if (right + a.width <= host.width - FLOATING_PANEL_MARGIN_PX) {
      x = right;
    } else {
      y = Math.max(FLOATING_PANEL_MARGIN_PX, b.y - a.height - gap);
    }
  }

  const clamped = clampPanelPosition(x, y, mover.size, host);
  return {
    layout: withHorizontalEdgeInset(
      {
        ...mover.layout,
        x: clamped.x,
        y: clamped.y,
        wall: mover.layout.wall,
      },
      mover.size,
      host,
    ),
  };
}

export function clampPanelPosition(
  x: number,
  y: number,
  panel: PanelSize,
  host: HostSize,
): { readonly x: number; readonly y: number } {
  const maxX = Math.max(FLOATING_PANEL_MARGIN_PX, host.width - panel.width - FLOATING_PANEL_MARGIN_PX);
  const maxY = Math.max(FLOATING_PANEL_MARGIN_PX, host.height - panel.height - FLOATING_PANEL_MARGIN_PX);
  return {
    x: clamp(x, FLOATING_PANEL_MARGIN_PX, maxX),
    y: clamp(y, FLOATING_PANEL_MARGIN_PX, maxY),
  };
}

export function snapToWall(
  x: number,
  y: number,
  panel: PanelSize,
  host: HostSize,
  threshold: number = FLOATING_PANEL_SNAP_PX,
): { readonly x: number; readonly y: number; readonly wall: FloatingPanelWall | null } {
  const rightX = host.width - panel.width - FLOATING_PANEL_MARGIN_PX;
  const bottomY = host.height - panel.height - FLOATING_PANEL_MARGIN_PX;
  const distLeft = x - FLOATING_PANEL_MARGIN_PX;
  const distRight = rightX - x;
  const distTop = y - FLOATING_PANEL_MARGIN_PX;
  const distBottom = bottomY - y;

  let wall: FloatingPanelWall | null = null;
  let nextX = x;
  let nextY = y;
  let best = threshold;

  if (distLeft <= best) {
    wall = "left";
    nextX = FLOATING_PANEL_MARGIN_PX;
    best = distLeft;
  }
  if (distRight <= best) {
    wall = "right";
    nextX = Math.max(FLOATING_PANEL_MARGIN_PX, rightX);
    best = distRight;
  }
  if (distTop <= best) {
    wall = "top";
    nextY = FLOATING_PANEL_MARGIN_PX;
    best = distTop;
  }
  if (distBottom <= best) {
    wall = "bottom";
    nextY = Math.max(FLOATING_PANEL_MARGIN_PX, bottomY);
  }

  const clamped = clampPanelPosition(nextX, nextY, panel, host);
  return { ...clamped, wall };
}

export type SnapResult = {
  readonly x: number;
  readonly y: number;
  readonly wall: FloatingPanelWall | null;
  readonly stack: FloatingPanelStack | null;
  readonly guide: SnapGuide | null;
};

/**
 * Choose the nearest wall or peer top/bottom snap. Peer snaps require roughly
 * overlapping X (or near peer.x) so panels join as a vertical stack.
 */
export function findBestSnap(
  draggingId: string,
  x: number,
  y: number,
  size: PanelSize,
  peers: readonly PlacedPanel[],
  host: HostSize,
  peerTitles: Readonly<Record<string, string>> = {},
  threshold: number = FLOATING_PANEL_SNAP_PX,
): SnapResult {
  const wallSnap = snapToWall(x, y, size, host, threshold);
  let wallCandidate: SnapResult | null = null;
  if (wallSnap.wall !== null) {
    const dist =
      wallSnap.wall === "left" || wallSnap.wall === "right"
        ? Math.abs(wallSnap.x - x)
        : Math.abs(wallSnap.y - y);
    if (dist <= threshold) {
      wallCandidate = {
        x: wallSnap.x,
        y: wallSnap.y,
        wall: wallSnap.wall,
        stack: null,
        guide: wallSnapGuide(wallSnap.wall, wallSnap.x, wallSnap.y, size, host),
      };
    }
  }

  let peerCandidate: SnapResult | null = null;
  let peerDist = threshold + 1;
  for (const peer of peers) {
    if (peer.id === draggingId) continue;
    if (
      wouldCreateStackCycle(
        [
          {
            id: draggingId,
            layout: { x, y, wall: null, collapsed: false, stack: null, rightInset: null },
            size,
          },
          ...peers,
        ],
        draggingId,
        peer.id,
      )
    ) {
      continue;
    }

    const peerTitle = peerTitles[peer.id] ?? peer.id;
    if (!horizontalSnapOk(x, size.width, peer.layout.x, peer.size.width, threshold)) {
      continue;
    }

    const belowY = peer.layout.y + peer.size.height + FLOATING_PANEL_STACK_GAP_PX;
    const aboveY = peer.layout.y - size.height - FLOATING_PANEL_STACK_GAP_PX;
    const alignX = peer.layout.x;

    const belowDist = Math.abs(y - belowY);
    if (belowDist < peerDist && belowDist <= threshold) {
      peerDist = belowDist;
      const clamped = clampPanelPosition(alignX, belowY, size, host);
      peerCandidate = {
        x: clamped.x,
        y: clamped.y,
        wall: peer.layout.wall,
        stack: { peerId: peer.id, side: "below" },
        guide: peerSnapGuide(peer, "below", peerTitle, size),
      };
    }

    const aboveDist = Math.abs(y - aboveY);
    if (aboveDist < peerDist && aboveDist <= threshold) {
      peerDist = aboveDist;
      const clamped = clampPanelPosition(alignX, aboveY, size, host);
      peerCandidate = {
        x: clamped.x,
        y: clamped.y,
        wall: peer.layout.wall,
        stack: { peerId: peer.id, side: "above" },
        guide: peerSnapGuide(peer, "above", peerTitle, size),
      };
    }
  }

  // Peer edge snaps win over walls when both are in range so right-edge stacks
  // can attach to each other instead of only the host wall.
  if (peerCandidate !== null) return peerCandidate;
  if (wallCandidate !== null) return wallCandidate;

  const clamped = clampPanelPosition(x, y, size, host);
  return { x: clamped.x, y: clamped.y, wall: null, stack: null, guide: null };
}

function horizontalSnapOk(
  x: number,
  width: number,
  peerX: number,
  peerWidth: number,
  threshold: number,
): boolean {
  if (Math.abs(x - peerX) <= threshold) return true;
  const a0 = x;
  const a1 = x + width;
  const b0 = peerX;
  const b1 = peerX + peerWidth;
  const overlap = Math.min(a1, b1) - Math.max(a0, b0);
  return overlap >= Math.min(width, peerWidth) * 0.35;
}

function wallSnapGuide(
  wall: FloatingPanelWall,
  panelX: number,
  panelY: number,
  size: PanelSize,
  host: HostSize,
): SnapGuide {
  const t = FLOATING_PANEL_SNAP_GUIDE_PX;
  if (wall === "left") {
    return {
      kind: "wall",
      orientation: "vertical",
      x: FLOATING_PANEL_MARGIN_PX,
      y: panelY,
      width: t,
      height: size.height,
      label: "Left wall",
    };
  }
  if (wall === "right") {
    return {
      kind: "wall",
      orientation: "vertical",
      x: host.width - FLOATING_PANEL_MARGIN_PX - t,
      y: panelY,
      width: t,
      height: size.height,
      label: "Right wall",
    };
  }
  if (wall === "top") {
    return {
      kind: "wall",
      orientation: "horizontal",
      x: panelX,
      y: FLOATING_PANEL_MARGIN_PX,
      width: size.width,
      height: t,
      label: "Top wall",
    };
  }
  return {
    kind: "wall",
    orientation: "horizontal",
    x: panelX,
    y: host.height - FLOATING_PANEL_MARGIN_PX - t,
    width: size.width,
    height: t,
    label: "Bottom wall",
  };
}

function peerSnapGuide(
  peer: PlacedPanel,
  side: "below" | "above",
  peerTitle: string,
  draggingSize: PanelSize,
): SnapGuide {
  const t = FLOATING_PANEL_SNAP_GUIDE_PX;
  const width = Math.max(peer.size.width, draggingSize.width);
  const x = peer.layout.x;
  if (side === "below") {
    return {
      kind: "peer",
      orientation: "horizontal",
      x,
      y: peer.layout.y + peer.size.height - t / 2,
      width,
      height: t,
      label: `${peerTitle} · bottom`,
    };
  }
  return {
    kind: "peer",
    orientation: "horizontal",
    x,
    y: peer.layout.y - t / 2,
    width,
    height: t,
    label: `${peerTitle} · top`,
  };
}

/**
 * Pin wall-owned axes. Top/bottom keep `rightInset` so horizontal placement
 * tracks the host’s right edge across resizes (clamp is display-only).
 */
export function resolveAttachedLayout(
  layout: FloatingPanelLayout,
  panel: PanelSize,
  host: HostSize,
): FloatingPanelLayout {
  let x = layout.x;
  let y = layout.y;
  let rightInset = layout.rightInset;

  if (layout.wall === "left") {
    x = FLOATING_PANEL_MARGIN_PX;
    rightInset = null;
  } else if (layout.wall === "right") {
    x = Math.max(FLOATING_PANEL_MARGIN_PX, host.width - panel.width - FLOATING_PANEL_MARGIN_PX);
    rightInset = null;
  } else if (layout.wall === "top" || layout.wall === "bottom") {
    if (layout.wall === "top") y = FLOATING_PANEL_MARGIN_PX;
    else {
      y = Math.max(FLOATING_PANEL_MARGIN_PX, host.height - panel.height - FLOATING_PANEL_MARGIN_PX);
    }
    const inset =
      rightInset !== null && Number.isFinite(rightInset)
        ? rightInset
        : host.width - layout.x - panel.width;
    rightInset = inset;
    x = host.width - panel.width - inset;
  } else {
    rightInset = null;
  }

  const clamped = clampPanelPosition(x, y, panel, host);
  if (layout.wall === "top" || layout.wall === "bottom") {
    // Keep preferred rightInset even when the current host forces a left clamp.
    return { ...layout, x: clamped.x, y: clamped.y, rightInset };
  }
  return { ...layout, x: clamped.x, y: clamped.y, rightInset: null };
}

/** Record right-edge inset when attaching to top/bottom; clear otherwise. */
export function withHorizontalEdgeInset(
  layout: FloatingPanelLayout,
  panel: PanelSize,
  host: HostSize,
): FloatingPanelLayout {
  if (layout.wall === "top" || layout.wall === "bottom") {
    return {
      ...layout,
      rightInset: host.width - layout.x - panel.width,
    };
  }
  if (layout.rightInset === null) return layout;
  return { ...layout, rightInset: null };
}

export function panelSizeForState(
  collapsed: boolean,
  _wall: FloatingPanelWall | null,
  expanded: PanelSize,
  title: string = "",
): PanelSize {
  if (!collapsed) return expanded;
  // All walls / floating: upright heading strip (never sideways into the wall).
  return {
    width: Math.max(expanded.width, collapsedStripMinWidth(title)),
    height: FLOATING_PANEL_WALL_TAB_PX,
  };
}

function collapsedStripMinWidth(title: string): number {
  const chars = Math.max(1, title.trim().length);
  const titlePx = chars * 7 + Math.max(0, chars - 1) * 0.8;
  const chrome = 18 /* grip */ + 18 /* collapse */ + 10 /* gaps/pad */;
  return Math.ceil(Math.max(FLOATING_PANEL_WIDTH_PX, chrome + titlePx));
}

export function loadPanelLayouts(): Record<string, FloatingPanelLayout> {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed === null || typeof parsed !== "object") return {};
    const out: Record<string, FloatingPanelLayout> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      const normalized = normalizeStoredLayout(value);
      if (normalized !== null) out[id] = normalized;
    }
    return out;
  } catch {
    return {};
  }
}

export function savePanelLayout(panelId: string, layout: FloatingPanelLayout): void {
  if (typeof localStorage === "undefined") return;
  try {
    const all = loadPanelLayouts();
    all[panelId] = layout;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore quota / private mode.
  }
}

export function getOrCreateLayout(
  panelId: string,
  stackIndex: number,
  host: HostSize,
  options: { readonly defaultBelowPeerId?: string } = {},
): FloatingPanelLayout {
  const all = loadPanelLayouts();
  const stored =
    all[panelId] ??
    all[`defaults-${panelId}`] ??
    all[`selection-${panelId}`] ??
    all[`test-${panelId}`];
  if (stored !== undefined) {
    return stored;
  }
  const stack: FloatingPanelStack | null =
    options.defaultBelowPeerId !== undefined
      ? { peerId: options.defaultBelowPeerId, side: "below" }
      : null;
  return defaultStackedRightLayout(stackIndex, host, FLOATING_PANEL_WIDTH_PX, FLOATING_PANEL_DEFAULT_HEIGHT_PX, stack);
}

function normalizeStoredLayout(value: unknown): FloatingPanelLayout | null {
  if (value === null || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return null;
  const wall = isWall(raw.wall) ? raw.wall : null;
  const rightInset =
    typeof raw.rightInset === "number" && Number.isFinite(raw.rightInset)
      ? raw.rightInset
      : null;
  return {
    x: raw.x as number,
    y: raw.y as number,
    wall,
    collapsed: raw.collapsed === true,
    stack: isStack(raw.stack) ? raw.stack : null,
    rightInset: wall === "top" || wall === "bottom" ? rightInset : null,
  };
}

function isWall(value: unknown): value is FloatingPanelWall {
  return value === "top" || value === "right" || value === "bottom" || value === "left";
}

function isStack(value: unknown): value is FloatingPanelStack {
  if (value === null || typeof value !== "object") return false;
  const raw = value as Record<string, unknown>;
  return (
    typeof raw.peerId === "string" &&
    raw.peerId.length > 0 &&
    (raw.side === "below" || raw.side === "above")
  );
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
