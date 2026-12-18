# Positioning

World-space placement and size for nodes (and free connector endpoints).

## Coordinate system

- Origin at the **top-left**; `+x` right, `+y` down.
- Units are diagram world pixels (not CSS viewport pixels after zoom).
- Default grid: `gridUnitPx: 16`, `snapEnabled: true`. Major cell = `6 × gridUnitPx` (96 at default).

## Node transform

| Field | Meaning |
|-------|---------|
| `bounds` | **Base_Bounds** — intrinsic AABB at scale 1. Position is `bounds.x` / `bounds.y`; size is `bounds.width` / `bounds.height`. |
| `scaleX`, `scaleY` | Multiply visual size; do **not** mutate `bounds` width/height when scaling. Prefer leaving both at `1` and sizing via `bounds`. |
| `rotation` | Degrees about the node center; normalized to `[0, 360)` by the store. Frame nodes must stay at `0`. |
| `zIndex` | Stacking order shared with connectors; higher draws and hits above lower. |

Visual size ≈ `bounds.width × |scaleX|` by `bounds.height × |scaleY|`.

## Authoring guidelines

1. Set position with `bounds.x` / `bounds.y`.
2. Set size with `bounds.width` / `bounds.height`; keep `scaleX` and `scaleY` at `1`.
3. Leave gaps between nodes so connectors (especially `orthogonal`) can route cleanly — e.g. 40–80 world units between boxes for simple flowcharts.
4. Align related nodes on shared x or y when it helps readability.
5. Put frames behind content: lower `zIndex` on the frame than nodes inside it (frames also use a dedicated stack band in the editor; for JSON, a lower `zIndex` is enough).

## Free endpoints

Connector `{ "kind": "free", "position": { "x", "y" } }` uses the same world coordinates as node bounds.
