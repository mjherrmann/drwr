/**
 * Shared domain types for drwr.
 *
 * Branded ids, primitive geometry/enum types, visual styles, node/connector
 * records, and the document aggregate. No engine runtime — Feature_Artifacts
 * (e.g. `@drwr/collab`) may depend on this package without embedding Doc_Engine.
 */

export * from "./ids";
export * from "./primitives";
export * from "./style";
export * from "./records";
export * from "./document";
