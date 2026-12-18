# Connectors

Edges between nodes (or free world points). Only registered connector type in product plugins: `"default"`.

## Common connector fields

| Field | Type | Notes |
|-------|------|--------|
| `id` | string | Unique within the document |
| `type` | string | Always `"default"` |
| `source`, `target` | `EndpointRef` | See below |
| `routing` | string | `"straight"` \| `"bezier"` \| `"orthogonal"` (default `"straight"`) |
| `waypoints` | `{ x, y }[]` | Extra path points in world space; often `[]` |
| `zIndex` | number | Shared stack with nodes |
| `style` | `ConnectorStyle` | See below |
| `arrowStart`, `arrowEnd` | string | Optional; omit or `"none"` \| `"triangle"` \| `"diamond"` \| `"circle"` |
| `label` | `DiagramLabel` | Optional; same label fields as nodes |
| `payload` | object | Empty `{}` for `"default"` |

### ConnectorStyle

```json
{
  "stroke": "#171717",
  "strokeWidth": 1,
  "strokeDasharray": "solid",
  "opacity": 1
}
```

## Endpoints

```json
{ "kind": "port", "nodeId": "n1", "portId": "east" }
```

```json
{ "kind": "free", "position": { "x": 100, "y": 200 } }
```

| Kind | Fields |
|------|--------|
| `port` | `nodeId` required; `portId` optional (omit = legacy center attachment — prefer an explicit port) |
| `free` | `position: { x, y }` in world space |

### Port ids

Most shapes expose adaptive perimeter ports. For simple diagrams prefer **named cardinals**:

- Edge midpoints: `north`, `east`, `south`, `west`
- Corners: `nw`, `ne`, `se`, `sw`

Optional denser ports along long edges: `p:{edge}:{t}` where `edge` is `n` \| `e` \| `s` \| `w` and `t` ∈ `[0, 1]` (e.g. `p:n:0.25`).

**Frame** nodes advertise **no ports** — do not use `kind: "port"` targeting a frame. Use free endpoints or connect only to other shape types.

## Patterns

- Flowchart A → B: `source.portId: "east"`, `target.portId: "west"` (or north/south for vertical).
- Directed edge: set `arrowEnd` to `"triangle"` (leave `arrowStart` omitted / none).
- Standalone line: both ends `kind: "free"`.
- Orthogonal routes: `"routing": "orthogonal"` with empty or sparse `waypoints` unless you need explicit elbows.
