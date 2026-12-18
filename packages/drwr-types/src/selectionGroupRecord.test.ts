/**
 * Smoke tests for Selection_Group record shape and type exports.
 */

import { describe, expect, it } from "vitest";

import {
  asConnectorId,
  asGroupId,
  asNodeId,
  type GroupMemberRef,
  type SelectionGroupRecord,
} from "./index";

describe("SelectionGroupRecord shape", () => {
  it("smoke-constructs a nested group with node, connector, and nested group refs", () => {
    const inner: SelectionGroupRecord = {
      id: asGroupId("g-inner"),
      memberRefs: [
        { kind: "node", id: asNodeId("n1") },
        { kind: "node", id: asNodeId("n2") },
      ],
    };
    const memberRefs: readonly GroupMemberRef[] = [
      { kind: "node", id: asNodeId("n3") },
      { kind: "connector", id: asConnectorId("c1") },
      { kind: "group", id: inner.id },
    ];
    const outer: SelectionGroupRecord = {
      id: asGroupId("g-outer"),
      memberRefs,
      locked: false,
      templateInstance: false,
    };

    expect(outer.memberRefs).toHaveLength(3);
    expect(outer.memberRefs[2]).toEqual({ kind: "group", id: inner.id });
    expect(inner.memberRefs.length).toBeGreaterThanOrEqual(2);
  });

  it("expects user-created groups to have memberRefs.length >= 2", () => {
    const userGroup: SelectionGroupRecord = {
      id: asGroupId("g-user"),
      memberRefs: [
        { kind: "node", id: asNodeId("a") },
        { kind: "node", id: asNodeId("b") },
      ],
    };
    expect(userGroup.memberRefs.length).toBeGreaterThanOrEqual(2);
  });
});
