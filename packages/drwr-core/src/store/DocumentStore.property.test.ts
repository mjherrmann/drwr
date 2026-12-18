import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DocumentStore } from "./DocumentStore";
import { createEmptyDocument, createNodeRecord, DEFAULT_SHAPE_STYLE } from "./factories";
import { DiagramEventBus } from "../events";
import { asNodeId } from "../types";
import type { GridSettings } from "../types";

describe("Property 2: Independent node opacity fields", () => {
  it("factory defaults fillOpacity and strokeOpacity to 1 with no opacity key", () => {
    fc.assert(
      fc.property(fc.integer({ min: 10, max: 400 }), fc.integer({ min: 10, max: 400 }), (width, height) => {
        const node = createNodeRecord({
          id: asNodeId("n1"),
          type: "rectangle",
          bounds: { x: 0, y: 0, width, height },
        });

        expect(node.style.fillOpacity).toBe(1);
        expect(node.style.strokeOpacity).toBe(1);
        expect("opacity" in node.style).toBe(false);
        expect(node.style).toEqual(DEFAULT_SHAPE_STYLE);
      }),
    );
  });
});

describe("Property 6: grid:changed on update", () => {
  it("emits exactly one grid:changed payload deeply equal to the new settings", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 256 }), fc.boolean(), (gridUnitPx, snapEnabled) => {
        const bus = new DiagramEventBus();
        const store = new DocumentStore(createEmptyDocument(), { eventBus: bus });
        const payloads: GridSettings[] = [];
        bus.on("grid:changed", (payload) => payloads.push(payload));

        store.updateGrid({ gridUnitPx, snapEnabled });

        expect(payloads).toHaveLength(1);
        expect(payloads[0]).toEqual({ gridUnitPx, snapEnabled });
      }),
    );
  });
});
