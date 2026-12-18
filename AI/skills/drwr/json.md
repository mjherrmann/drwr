# Document JSON

Serialized form produced/consumed by `DocumentSerializer` (`SerializedDiagramDocument`).

## Top-level document

```json
{
  "id": "document-1",
  "name": "Untitled",
  "version": 1,
  "viewport": { "panX": 0, "panY": 0, "zoom": 1 },
  "grid": { "gridUnitPx": 16, "snapEnabled": true },
  "nodes": [],
  "connectors": []
}
```

### Optional top-level fields

| Field | When to include |
|-------|-----------------|
| `defaults` | Document-wide fill/stroke/label defaults (`DiagramDefaults`) |
| `customColors` | User colour swatches (`"#rrggbb"` strings) |
| `groups` | Selection groups — skip for basic AI diagrams |
| `meta` | Collaboration markers — skip unless required |

### DiagramDefaults (optional)

```json
{
  "fill": "#e4e4e7",
  "stroke": "#171717",
  "strokeWidth": 1,
  "labelFontSize": 12,
  "labelFontFamily": "sans-serif",
  "labelFontWeight": 400,
  "labelColor": "#111827",
  "connectorCrossing": "none"
}
```

`connectorCrossing`: `"none"` \| `"jump"` \| `"gap"`.

## Serialized node

```json
{
  "id": "n1",
  "type": "rectangle",
  "bounds": { "x": 0, "y": 0, "width": 120, "height": 80 },
  "rotation": 0,
  "scaleX": 1,
  "scaleY": 1,
  "zIndex": 0,
  "style": {
    "fill": "#e4e4e7",
    "stroke": "#171717",
    "strokeWidth": 1,
    "strokeDasharray": "solid",
    "fillOpacity": 1,
    "strokeOpacity": 1
  },
  "label": { "text": "Start" },
  "payload": { "width": 120, "height": 80 }
}
```

- `payload` is **required** in serialized JSON (may be `{}`).
- Omit `label` when there is no text and no label styling to persist.
- Unknown `type` → deserialize error. See [shapes.md](shapes.md).

## Serialized connector

```json
{
  "id": "c1",
  "type": "default",
  "source": { "kind": "port", "nodeId": "n1", "portId": "east" },
  "target": { "kind": "port", "nodeId": "n2", "portId": "west" },
  "routing": "straight",
  "waypoints": [],
  "zIndex": 0,
  "style": {
    "stroke": "#171717",
    "strokeWidth": 1,
    "strokeDasharray": "solid",
    "opacity": 1
  },
  "arrowEnd": "triangle",
  "payload": {}
}
```

See [connectors.md](connectors.md) for endpoints, routing, and arrows.

## Rules

1. Every `nodes[].type` and `connectors[].type` must be registered (`default` for connectors; catalog types for nodes).
2. Connector `nodeId`s must refer to nodes that exist in `nodes`.
3. Prefer omitting empty optionals (`groups`, unused arrows, empty labels).
4. Worked samples: [examples.md](examples.md).
