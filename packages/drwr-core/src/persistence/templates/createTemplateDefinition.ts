/**
 * Build a TemplateDefinition with auto-generated id and timestamps.
 */

import {
  TEMPLATE_DEFINITION_VERSION,
  asTemplateId,
  type TemplateDefinition,
  type TemplateId,
  type TemplateSnapshot,
} from "./types";

export interface CreateTemplateDefinitionArgs {
  readonly name: string;
  readonly snapshot: TemplateSnapshot;
  readonly id?: TemplateId;
  readonly now?: string;
}

/** Construct a v1 TemplateDefinition ready for catalog upsert. */
export function createTemplateDefinition(
  args: CreateTemplateDefinitionArgs,
): TemplateDefinition {
  const now = args.now ?? new Date().toISOString();
  return {
    version: TEMPLATE_DEFINITION_VERSION,
    id: args.id ?? asTemplateId(crypto.randomUUID()),
    name: args.name,
    createdAt: now,
    updatedAt: now,
    snapshot: args.snapshot,
    customGroupId: null,
  };
}
