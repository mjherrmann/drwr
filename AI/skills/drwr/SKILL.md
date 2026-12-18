---
name: drwr
description: >-
  Authors loadable drwr diagram JSON documents: choose shapes, position nodes,
  connect endpoints, and emit SerializedDiagramDocument. Use when creating or
  editing drwr diagrams, diagram JSON, shapes, connectors, or canvas documents.
---

# drwr diagram authoring

Produce a single **serialized diagram document** that `DocumentSerializer` can load. Do not invent editor commands, history ops, or unregistered shape `type` strings.

## Workflow

1. Choose `typeId`s from the shape catalog — read [shapes.md](shapes.md).
2. Place and size nodes — read [positioning.md](positioning.md).
3. Wire connectors (ports or free ends) — read [connectors.md](connectors.md).
4. Emit one document object — read [json.md](json.md); see [examples.md](examples.md).

## Missing-shape fallback

If no catalog `typeId` fits (custom icon, logo, odd geometry), use an **`image`** node with a raster or SVG in `payload.src`. Never invent unknown `type` values — they fail deserialize. Details in [shapes.md](shapes.md).

## Section index

| Need | Read |
|------|------|
| typeIds, style, label, payload, image/SVG fallback | [shapes.md](shapes.md) |
| bounds, scale, rotation, zIndex, spacing | [positioning.md](positioning.md) |
| endpoints, ports, routing, arrows | [connectors.md](connectors.md) |
| document envelope and field lists | [json.md](json.md) |
| worked JSON samples | [examples.md](examples.md) |

## Output rule

Always emit **one** serialized document JSON object (nodes + connectors inside it). Omit unused optional top-level fields (`groups`, `defaults`, `customColors`, `meta`) unless needed.
