/**
 * Port helpers for basic shapes.
 *
 * Live `getPorts` on shape types use {@link adaptivePerimeterPorts} from `@drwr/core`
 * (with `DEFAULT_GRID_UNIT_PX` when context is omitted). {@link perimeterPorts} remains
 * the fixed-16 fixture/oracle for tests.
 *
 * @deprecated Prefer importing port utilities from `@drwr/core`. Outline projection
 * stays in outlineAttachment.
 */
export {
  adaptivePerimeterPorts,
  perimeterPorts,
  defaultEdgePorts,
  portMarkerWorld,
  portWorldTangent,
  resolvePortWorld,
  resolvePortWorldFromRegistry,
  type ResolvedPortWorld,
  type ResolvePortWorldOptions,
} from "@drwr/core";
export { projectPortAttachment, outlineOutwardNormal } from "./outlineAttachment";
