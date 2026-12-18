// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { DiagramEngine } from "@drwr/core";

import { CONNECTION_TOOL_ID } from "./tools/ConnectionTool";
import { CONNECTORS_PLUGIN_ID, connectorsPlugin } from "./plugin";
import { DEFAULT_CONNECTOR_TYPE_ID, defaultConnectorType } from "./connectorType";

describe("connectorsPlugin", () => {
  it("registers the default connector type and connection tool", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(connectorsPlugin);

    expect(engine.pluginHost.hasPlugin(CONNECTORS_PLUGIN_ID)).toBe(true);
    expect(engine.pluginHost.connectorRegistry.has(DEFAULT_CONNECTOR_TYPE_ID)).toBe(true);
    expect(engine.pluginHost.toolRegistry.has(CONNECTION_TOOL_ID)).toBe(true);
  });

  it("exposes a complete svg/canvas2d/json renderer triad", () => {
    expect(defaultConnectorType.renderers.svg).toBeDefined();
    expect(defaultConnectorType.renderers.canvas2d).toBeDefined();
    expect(defaultConnectorType.renderers.json).toBeDefined();
  });

  it("rejects a duplicate installation", () => {
    const engine = new DiagramEngine();
    engine.registerPlugin(connectorsPlugin);
    expect(() => engine.registerPlugin(connectorsPlugin)).toThrow();
  });
});
