# Examples

Minimal documents an agent can emit. Field semantics: [json.md](json.md), [shapes.md](shapes.md), [connectors.md](connectors.md).

## Two boxes and an arrow

```json
{
  "id": "document-1",
  "name": "Simple flow",
  "version": 1,
  "viewport": { "panX": 0, "panY": 0, "zoom": 1 },
  "grid": { "gridUnitPx": 16, "snapEnabled": true },
  "nodes": [
    {
      "id": "n1",
      "type": "rectangle",
      "bounds": { "x": 40, "y": 80, "width": 120, "height": 80 },
      "rotation": 0,
      "scaleX": 1,
      "scaleY": 1,
      "zIndex": 1,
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
    },
    {
      "id": "n2",
      "type": "diamond",
      "bounds": { "x": 280, "y": 70, "width": 100, "height": 100 },
      "rotation": 0,
      "scaleX": 1,
      "scaleY": 1,
      "zIndex": 1,
      "style": {
        "fill": "#e4e4e7",
        "stroke": "#171717",
        "strokeWidth": 1,
        "strokeDasharray": "solid",
        "fillOpacity": 1,
        "strokeOpacity": 1
      },
      "label": { "text": "Decide?" },
      "payload": { "width": 100, "height": 100 }
    }
  ],
  "connectors": [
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
  ]
}
```

## Custom icon via SVG `image` fallback

When no catalog shape fits, use `image` with an SVG data URL:

```json
{
  "id": "icon-1",
  "type": "image",
  "bounds": { "x": 40, "y": 40, "width": 64, "height": 64 },
  "rotation": 0,
  "scaleX": 1,
  "scaleY": 1,
  "zIndex": 1,
  "style": {
    "fill": "#e4e4e7",
    "stroke": "#171717",
    "strokeWidth": 1,
    "strokeDasharray": "solid",
    "fillOpacity": 1,
    "strokeOpacity": 1
  },
  "payload": {
    "src": "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Ccircle cx='32' cy='32' r='28' fill='%234f46e5'/%3E%3C/svg%3E",
    "naturalWidth": 64,
    "naturalHeight": 64
  }
}
```

Embed that node inside a normal document `nodes` array; connectors can attach to its cardinal ports (`north` / `east` / `south` / `west`).
