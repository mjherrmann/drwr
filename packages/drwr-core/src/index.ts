/**
 * Public API surface for the pure-TypeScript drwr diagram engine.
 *
 * Named exports only (no default export). Modules are re-exported here as they
 * are implemented across the platform waves.
 */

export const DRWR_CORE_VERSION = "0.0.0";

export * from "./config";
export * from "./debug";
export * from "./types";
export * from "./events";
export * from "./store";
export * from "./geometry";
export * from "./selection/selectionUtils";
export * from "./selection/groupIndex";
export * from "./selection/lockGates";
export * from "./selection/agreeOn";
export * from "./selection/resolveApplicableTools";
export * from "./plugins";
export * from "./history";
export * from "./commands";
export * from "./overlay";
export * from "./ports";
export * from "./viewport";
export * from "./render";
export * from "./persistence";
export * from "./templates";
export * from "./registry";
export * from "./engine";
export * from "./export";
export * from "./clipboard";
