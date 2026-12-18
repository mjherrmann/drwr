# Plugin examples

## 1. Shape-only plugin

```ts
import {
  createNodeRecord,
  type DiagramPlugin,
  type NodeRecord,
  type NodeTypeDefinition,
} from "@drwr/core";

const TYPE_ID = "star";

function createStarNodeType(): NodeTypeDefinition {
  return {
    typeId: TYPE_ID,
    createDefault(partial?: Partial<NodeRecord>): NodeRecord {
      const base = createNodeRecord({
        id: partial?.id ?? ("star-placeholder" as NodeRecord["id"]),
        type: TYPE_ID,
        bounds: partial?.bounds ?? { x: 0, y: 0, width: 80, height: 80 },
      });
      return partial === undefined ? base : { ...base, ...partial };
    },
    getPorts: () => [], // or adaptivePerimeterPorts(...)
    palette: { typeId: TYPE_ID, label: "Star", category: "basic" },
    supportedToolCategories: ["style", "label", "align", "group"],
    renderers: {
      svg: { drawLocal(group, node, ctx) { /* … */ } },
      canvas2d: { drawLocal(c2d, node, ctx) { /* … */ } },
      json: {
        serialize: () => ({}),
        deserialize: () => ({}),
      },
    },
  };
}

export const starShapesPlugin: DiagramPlugin = {
  id: "plugin-shapes-star",
  install(ctx): void {
    ctx.nodeRegistry.register(createStarNodeType());
  },
};
```

## 2. Connector type + crossing prepare

```ts
import type { ConnectorTypeDefinition, DiagramPlugin } from "@drwr/core";

const def: ConnectorTypeDefinition = {
  typeId: "default",
  computePath(routing) {
    return { svgPath: "…", points: [routing.sourcePoint, routing.targetPoint] };
  },
  renderers: {
    svg: { drawPath(group, connector, path, ctx) { /* … */ } },
    canvas2d: { drawPath(c2d, connector, path, ctx) { /* … */ } },
    json: {
      serialize: () => ({}),
      deserialize: () => ({}),
    },
  },
  supportedToolCategories: ["style", "connector", "label"],
};

export const connectorsPlugin: DiagramPlugin = {
  id: "plugin-connectors",
  install(ctx): void {
    ctx.connectorRegistry.register(def);
    ctx.connectorRegistry.setPrepareConnectorCrossings((document, paths) => {
      // return map of DecoratedConnectorStroke for connectors that need jumps/gaps
      return new Map();
    });
  },
};
```

## 3. Canvas tool

```ts
import type { CanvasTool, DiagramPlugin } from "@drwr/core";

const TOOL_ID = "my-place-tool";

const placeTool: CanvasTool = {
  id: TOOL_ID,
  onPointerDown(event, ctx) {
    const world = ctx.screenToWorld(ctx.pointerScreenPoint(event));
    // create node / start gesture via ctx.engine …
  },
};

export const placeToolPlugin: DiagramPlugin = {
  id: "plugin-place-tool",
  install(ctx): void {
    ctx.toolRegistry.register(placeTool);
    ctx.registerPaletteItem({
      typeId: "my-place",
      label: "Place",
      category: "basic",
      canvasToolId: TOOL_ID,
    });
  },
};
```

## 4. Selection tool + UI binding

```ts
import { TOOL_CATEGORIES, type DiagramPlugin } from "@drwr/core";

export const styleToolsPlugin: DiagramPlugin = {
  id: "plugin-style-tools",
  install(ctx): void {
    ctx.toolRegistry.registerSelectionTool({
      toolId: "style-fill",
      label: "Fill",
      category: TOOL_CATEGORIES.style,
      isDefaultTool: false,
      applyMode: "perTarget",
      surfaces: ["propertiesPanel"],
      applicability: { minSelectedCount: 1 },
      propertiesOrder: 10,
    });

    // Optional: bind UI here, or leave to app bootstrap
    ctx.selectionToolUiRegistry.register({
      toolId: "style-fill",
      PropertiesPanel: FillPanel, // opaque; host casts to React
    });
  },
};
```

## 5. UI contribution only

```ts
import type { DiagramPlugin } from "@drwr/core";

export const chromePlugin: DiagramPlugin = {
  id: "plugin-my-chrome",
  install(ctx): void {
    ctx.uiRegistry.register({
      id: "my.chrome",
      slot: "canvas.chrome",
      order: 20,
      component: MyChrome,
    });
  },
};
```

## 6. Bootstrap install order

```ts
const engine = new DiagramEngine({ pluginHost, templateCatalog });
engine.registerPlugin(persistencePlugin({ repository }));
engine.registerPlugin(basicShapesPlugin);
engine.registerPlugin(contentShapesPlugin);
engine.registerPlugin(frameShapesPlugin);
engine.registerPlugin(connectorsPlugin);
engine.registerPlugin(selectionGroupsPlugin);
engine.registerPlugin(myPlugin); // after deps it needs
```

Duplicate `plugin.id` or `typeId` throws at register — fail fast in tests with a fresh `DiagramEngine`.
