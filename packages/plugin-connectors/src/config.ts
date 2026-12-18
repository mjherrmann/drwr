/**
 * Connector plugin constants.
 *
 * Routing and magnet radius come from `@drwr/core`; this module re-exports them
 * and adds connector-specific defaults (style, visibility radius, orthogonal stub).
 */

export {
  DEFAULT_CONNECTOR_ROUTING,
  PORT_MAGNET_RADIUS,
} from "@drwr/core";
import { PORT_MAGNET_RADIUS } from "@drwr/core";
import type { ConnectorStyle } from "@drwr/core";

/**
 * Radius for proximity port affordances during a connection drag (screen px).
 * Wider than {@link PORT_MAGNET_RADIUS} so nearby targets show × marks while
 * pickup stays cursor-sized.
 */
export const PORT_VISIBILITY_RADIUS = 80;

/** Light-scheme default connector stroke (near-black). */
export const DEFAULT_CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#171717",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

/** Dark-scheme default — light grey so lines read on the dark canvas. */
export const DARK_DEFAULT_CONNECTOR_STYLE: ConnectorStyle = {
  stroke: "#d4d4d8",
  strokeWidth: 1,
  strokeDasharray: "solid",
  opacity: 1,
};

/** Resolve connector style defaults for the active color scheme. */
export function resolveDefaultConnectorStyle(): ConnectorStyle {
  if (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return DARK_DEFAULT_CONNECTOR_STYLE;
  }
  return DEFAULT_CONNECTOR_STYLE;
}

