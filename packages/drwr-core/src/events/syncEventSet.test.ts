import { describe, expect, it } from "vitest";
import type { DiagramEventType } from "./eventMap";
import { isDocumentMutatingEvent, isSyncEventType, SYNC_EVENT_SET, type SyncEventType } from "./syncEventSet";

const EXPECTED_SYNC_TYPES: readonly SyncEventType[] = [
  "node:added",
  "node:removed",
  "node:moved",
  "node:rotated",
  "node:scaled",
  "node:zChanged",
  "node:styled",
  "connector:added",
  "connector:removed",
  "connector:styled",
  "connector:zChanged",
  "connector:routingChanged",
  "connector:waypoint:added",
  "connector:waypoint:moved",
  "connector:waypoint:removed",
  "connector:endpoint:changed",
];

/** Bus events that must not participate in collab sync fan-out. */
const EXCLUDED_NON_SYNC_EXAMPLES: readonly DiagramEventType[] = [
  "viewport:changed",
  "selection:changed",
  "marquee:changed",
  "tool:changed",
  "connectPreview:changed",
  "placementPreview:changed",
  "snapGuides:changed",
  "gesture:preview",
  "history:changed",
  "document:loaded",
];

describe("SYNC_EVENT_SET", () => {
  it("contains every design-listed sync event type exactly once", () => {
    expect([...SYNC_EVENT_SET]).toEqual([...EXPECTED_SYNC_TYPES]);
    expect(new Set(SYNC_EVENT_SET).size).toBe(SYNC_EVENT_SET.length);
  });

  it("isSyncEventType accepts members and rejects non-members", () => {
    for (const type of SYNC_EVENT_SET) {
      expect(isSyncEventType(type)).toBe(true);
    }
    for (const type of EXCLUDED_NON_SYNC_EXAMPLES) {
      expect(isSyncEventType(type)).toBe(false);
    }
    expect(isSyncEventType("not-an-event")).toBe(false);
  });
});

describe("isDocumentMutatingEvent", () => {
  it("accepts all SYNC_EVENT_SET members (node/connector mutations)", () => {
    for (const type of SYNC_EVENT_SET) {
      expect(isDocumentMutatingEvent(type)).toBe(true);
    }
  });

  it("accepts document-level mutating events", () => {
    expect(isDocumentMutatingEvent("document:renamed")).toBe(true);
    expect(isDocumentMutatingEvent("document:defaultsChanged")).toBe(true);
    expect(isDocumentMutatingEvent("document:customColorsChanged")).toBe(true);
  });

  it("accepts group events", () => {
    expect(isDocumentMutatingEvent("group:added")).toBe(true);
    expect(isDocumentMutatingEvent("group:removed")).toBe(true);
    expect(isDocumentMutatingEvent("group:updated")).toBe(true);
  });

  it("rejects lifecycle/UI events that share document: prefix", () => {
    expect(isDocumentMutatingEvent("document:loaded")).toBe(false);
    expect(isDocumentMutatingEvent("document:saved")).toBe(false);
    expect(isDocumentMutatingEvent("document:saveStarted")).toBe(false);
    expect(isDocumentMutatingEvent("document:saveFailed")).toBe(false);
    expect(isDocumentMutatingEvent("document:listChanged")).toBe(false);
  });

  it("rejects non-mutating event types", () => {
    expect(isDocumentMutatingEvent("viewport:changed")).toBe(false);
    expect(isDocumentMutatingEvent("selection:changed")).toBe(false);
    expect(isDocumentMutatingEvent("history:changed")).toBe(false);
    expect(isDocumentMutatingEvent("tool:changed")).toBe(false);
    expect(isDocumentMutatingEvent("gesture:preview")).toBe(false);
    expect(isDocumentMutatingEvent("renderBackend:changed")).toBe(false);
    expect(isDocumentMutatingEvent("templateCatalog:changed")).toBe(false);
  });

  it("accepts hypothetical new node/connector/group events automatically", () => {
    expect(isDocumentMutatingEvent("node:labelChanged")).toBe(true);
    expect(isDocumentMutatingEvent("connector:labelStyled")).toBe(true);
    expect(isDocumentMutatingEvent("group:reordered")).toBe(true);
  });
});
