# Shapes

Catalog of placeable node `type` values and their attributes. Prefer a built-in type; use `image` only when none fit.

## Common node fields

Every serialized node has:

| Field | Type | Notes |
|-------|------|--------|
| `id` | string | Unique within the document |
| `type` | string | Registered `typeId` from this catalog |
| `bounds` | `{ x, y, width, height }` | Base_Bounds at scale 1 (world units) |
| `rotation` | number | Degrees, typically `[0, 360)` |
| `scaleX`, `scaleY` | number | Prefer `1`; size via `bounds` instead |
| `zIndex` | number | Shared stack with connectors; higher draws above |
| `style` | `ShapeStyle` | See below |
| `label` | `DiagramLabel` | Optional when empty; see below |
| `payload` | object | Type-specific; always present in serialized JSON |

### ShapeStyle

```json
{
  "fill": "#e4e4e7",
  "stroke": "#171717",
  "strokeWidth": 1,
  "strokeDasharray": "solid",
  "fillOpacity": 1,
  "strokeOpacity": 1
}
```

`strokeDasharray`: token such as `"solid"` / `"dashed"`, or a raw CSS dash array string.

Default fill/stroke match document `defaults` when present; otherwise approx. `#e4e4e7` / `#171717`.

### DiagramLabel

| Field | Notes |
|-------|--------|
| `text` | Required when label object is present |
| `fontSize`, `fontFamily`, `fontWeight`, `color` | Optional; copied from document defaults at create |
| `opacity` | `[0, 1]`; default `1` |
| `align` | `"left"` \| `"center"` \| `"right"` (default center) |
| `verticalAlign` | `"above"` \| `"top"` \| `"middle"` \| `"bottom"` (default middle) |
| `offset` | `{ x, y }` from anchor |
| `verticalAdjust` | Small world-space vertical nudge (negative = up) |

## Catalog

Default sizes assume grid unit `16` where noted. Major grid cell = `6 × gridUnitPx` (96 at default).

| `type` | Default bounds (w×h) | `payload` |
|--------|----------------------|-----------|
| `square` | 80×80 | `{ "width", "height", "cornerRadius"? }` |
| `rectangle` | 120×80 | `{ "width", "height", "cornerRadius"? }` |
| `diamond` | 100×100 | `{ "width", "height", "cornerRadius"? }` |
| `parallelogram` | 120×80 | `{ "width", "height", "cornerRadius"? }` |
| `triangle` | 100×≈86.6 | `{ "width", "height", "cornerRadius"? }` |
| `pentagon` | 100×100 | `{ "width", "height", "cornerRadius"? }` |
| `hexagon` | 100×100 | `{ "width", "height", "cornerRadius"? }` |
| `octagon` | 100×100 | `{ "width", "height", "cornerRadius"? }` |
| `circle` | 80×80 | `{ "width", "height" }` |
| `cylinder` | 100×120 | `{ "width", "height" }` |
| `postit` | 100×100 | `{ "width", "height" }` — default fill `#fde68a`, stroke `#ca8a04` |
| `text` | 160×40 | `{ "width", "height" }` — default fill/stroke opacity `0`; label text `"Text"` |
| `frame` | 480×480 (5 major cells) | `{}` — rotation always `0`; **no ports**; default fill `#ffffff`, stroke `#a1a1aa`; label outside top-left |
| `image` | 80×80 | `{ "src", "naturalWidth", "naturalHeight" }` |
| `code-block` | 288×288 (3 major cells) | `{ "content", "language"?, "fontSize"?, "showLineNumbers"? }` |

### Payload notes

- `width` / `height` in payload mirror `bounds` for most geometric types (informational on round-trip; size of record is still `bounds`).
- `cornerRadius` is world-space; omit or `0` for sharp corners. Only on cornered polygons listed above (not circle/cylinder/postit/text/frame/image/code-block).
- `code-block` `language` examples: `text`, `javascript`, `typescript`, `python`, `json`, `html`, `css`, `sql`, `bash`.
- `image.src`: loadable URL or data URL. Set `naturalWidth` / `naturalHeight` to the asset’s intrinsic pixel size.

### Special defaults

- **text**: transparent chrome (`fillOpacity` / `strokeOpacity` `0`); put the visible string in `label.text`.
- **frame**: do not rotate; do not attach port endpoints (see [connectors.md](connectors.md)).
- **postit**: warm yellow fill by default.

## Missing-shape fallback (`image`)

Prefer a catalog `type` first. If none matches:

1. Place an `image` node.
2. Set `payload.src` to a data URL (or other loadable URL) for a **raster** (`image/png`, `image/jpeg`, …) or **SVG** (`data:image/svg+xml,…` with UTF-8 SVG, optionally URL-encoded).
3. Set `naturalWidth` / `naturalHeight` to the intrinsic size; size the node with `bounds`.
4. Image nodes have adaptive perimeter ports — connectors attach like other shapes.

Do **not** invent unregistered `type` strings.

Minimal SVG data URL pattern:

```text
data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Ccircle cx='32' cy='32' r='28' fill='%234f46e5'/%3E%3C/svg%3E
```

See [examples.md](examples.md) for a full node.
