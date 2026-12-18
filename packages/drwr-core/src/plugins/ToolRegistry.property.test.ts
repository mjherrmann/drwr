import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { DefaultToolRegistry } from "./ToolRegistry";
import type { CanvasTool } from "./types";
import { DiagramEventBus } from "../events";

function tool(id: string): CanvasTool {
  return { id };
}

describe("Property 1: Tool change notification", () => {
  it("emits tool:changed exactly on each actual active-tool change and never on a no-op", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 6 }),
        fc.array(fc.nat(), { maxLength: 40 }),
        (toolIds, rawSequence) => {
          const bus = new DiagramEventBus();
          const registry = new DefaultToolRegistry();
          registry.attachEventBus(bus);
          for (const id of toolIds) registry.register(tool(id));

          const emitted: string[] = [];
          bus.on("tool:changed", (payload) => emitted.push(payload.toolId));

          // The first registered tool is active by default.
          let current = toolIds[0]!;
          const expected: string[] = [];

          const sequence = rawSequence.map((n) => toolIds[n % toolIds.length]!);
          for (const id of sequence) {
            registry.setActiveToolId(id);
            if (id !== current) {
              expected.push(id);
              current = id;
            }
          }

          expect(emitted).toEqual(expected);
          expect(registry.getActiveToolId()).toBe(current);
        },
      ),
    );
  });
});
