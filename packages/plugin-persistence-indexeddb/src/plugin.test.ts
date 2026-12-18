import { describe, expect, it } from "vitest";

import { INDEXED_DB_PERSISTENCE_PLUGIN_ID, indexedDbPersistencePlugin } from "./plugin";

describe("indexedDbPersistencePlugin", () => {
  it("exposes a stable plugin id", () => {
    expect(indexedDbPersistencePlugin().id).toBe(INDEXED_DB_PERSISTENCE_PLUGIN_ID);
  });
});