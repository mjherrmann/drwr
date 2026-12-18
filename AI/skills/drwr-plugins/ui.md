# UI contributions, overlays, and palette extras

## `UiContributionRegistry` (`ctx.uiRegistry`)

Shell chrome slots — React-free storage; hosts cast `component` to `React.ComponentType`.

### `UiSlotId`

| Slot | Typical use |
|------|-------------|
| `topBar.actions` | Top-bar action buttons |
| `topBar.center` | Top-bar center chrome |
| `topBar.meta` | Top-bar metadata |
| `documentTabs.trailing` | Far-right of the document tab row (e.g. Share) |
| `settings.section` | Settings panel section |
| `canvas.chrome` | Persistent canvas chrome |
| `canvas.overlay` | Overlay layer (e.g. Presence) |

### `UiContribution`

| Field | Notes |
|-------|--------|
| `id` | Unique within slot (re-register replaces same id) |
| `slot` | `UiSlotId` |
| `order?` | Sort key (lower first; default 0) |
| `component` | Opaque UI component |

```ts
ctx.uiRegistry.register({
  id: "collab.share",
  slot: "documentTabs.trailing",
  order: 10,
  component: SharePanel,
});
```

`list(slot)` / `subscribe(listener)` for hosts.

## `ContextMenuContributionRegistry` (`ctx.contextMenuRegistry`)

Plugin action items for shell context menus (React-free). Hosts resolve on open and render labels via `PluginContextMenuItems`.

**Scoped by menu:** every contribution **must** declare `menus` — the specific `ContextMenuId` values it applies to. Items never appear on menus outside that list.

### `ContextMenuId`

| Menu | Host | `target` shape |
|------|------|----------------|
| `documentTab` | `TabContextMenu` / `DocumentTabs` | `{ documentId; sessionId? }` |
| `shape` | `ShapeContextMenu` | `{ kind, nodeId\|connectorId, clientX, clientY, selection }` |
| `templateTile` | `TemplateTileContextMenu` / `ShapeToolbar` | `{ templateId, customGroupId }` |
| `paletteGroup` | custom-group header menu in `ShapeToolbar` | `{ groupId }` |
| `colorSwatch` | custom-swatch menu in `ColorPicker` | `{ color, index }` |

When adding a new context-menu surface, extend `ContextMenuId` and resolve that id from the host.

### `ContextMenuContribution`

| Field | Notes |
|-------|--------|
| `id` | Unique contribution id (re-register replaces same id on all menus) |
| `menus` | **Required.** Non-empty list of `ContextMenuId` — only these menus show the items |
| `order?` | Sort key within each listed menu (lower first; default 0) |
| `resolve(ctx)` | Return zero or more `{ id, label, disabled?, run }` items for this open |

```ts
// Share only on the document-tab menu — not shape / template / etc.
ctx.contextMenuRegistry.register({
  id: "collab.document-tab-share",
  menus: ["documentTab"],
  order: 10,
  resolve(ctx) {
    // ctx.menu is the open surface; narrow ctx.target by that id
    return [{ id: "collab.share", label: "Share", run: () => { /* … */ } }];
  },
});

// Same items on two menus:
ctx.contextMenuRegistry.register({
  id: "my.plugin.extra",
  menus: ["shape", "templateTile"],
  resolve: () => [{ id: "extra", label: "Extra…", run: () => {} }],
});
```

`list(menu)` / `resolve(menu, ctx)` / `subscribe(listener)` for hosts. Shell passes `engine`, optional `showToast`, and menu-specific `target`.

## `SelectionToolUiRegistry` (`ctx.selectionToolUiRegistry`)

Binds panels to a selection `toolId` (must match `SelectionToolDefinition.toolId`).

### `SelectionToolUiBinding`

| Field | Notes |
|-------|--------|
| `toolId` | Selection tool id |
| `PropertiesPanel?` | Opaque component for properties surface |
| `FloatingPanel?` | Opaque component for floating surface |

Hosts cast via `@drwr/react` helpers (`asReactSelectionToolBinding`, `SelectionToolUiProps`).

## Overlays (via `PluginContext` helpers)

Not separate registries — arrays on `PluginHost`, appended in install order.

### `SelectionOverlayRenderer`

```ts
{
  renderSvg(worldRoot: SVGGElement, ctx: SelectionOverlayContext): void;
  renderCanvas2d(ctx: CanvasRenderingContext2D, overlay: SelectionOverlayContext): void;
}
```

`SelectionOverlayContext`: `document`, `nodeRegistry`, `selection`, `marqueeRect`, optional `suppressGroupChrome`.

```ts
ctx.registerSelectionOverlay(renderer);
```

### `ConnectOverlayRenderer`

```ts
{
  renderSvg(worldRoot: SVGGElement, ctx: ConnectOverlayContext): void;
  renderCanvas2d(ctx: CanvasRenderingContext2D, overlay: ConnectOverlayContext): void;
}
```

`ConnectOverlayContext`: `document`, `nodeRegistry`, `hoveredNodeId`, optional `selection`, `pointerWorld`, `preview`, optional `activeToolId` (diagnostic only — does not gate drawing).

```ts
ctx.registerConnectOverlay(renderer);
```

Core already registers node selection + marquee overlays with built-in tools.

## Extra palette items

```ts
ctx.registerPaletteItem({
  typeId: "line",           // synthetic; not a node typeId
  label: "Line",
  category: "basic",
  canvasToolId: "line-tool", // activates this CanvasTool
});
```

Merged after node-type palette items in `PluginHost.getPaletteItems()`.

## Engine hooks plugins often use

From `ctx.engine` (not registries, but common in `install`):

- `eventBus.on(...)` — invalidate paths, sync state
- `setConnectPreviewReader(fn)` — bridge plugin-owned connect preview into render

Keep React imports out of `@drwr/core`; UI packages/`apps/drwr` own components and cast opaque registry entries.
