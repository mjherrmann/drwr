import { describe, expect, it } from "vitest";

import { createEmptyDocument } from "@drwr/core";

import { InMemoryPersistenceRepository } from "./inMemoryPersistenceRepository";

describe("InMemoryPersistenceRepository", () => {
  it("round-trips documents", async () => {
    const repo = new InMemoryPersistenceRepository();
    const doc = createEmptyDocument({ name: "A" });
    await repo.save(doc);
    const loaded = await repo.load(doc.id);
    expect(loaded.name).toBe("A");
    const list = await repo.list();
    expect(list).toHaveLength(1);
    await repo.delete(doc.id);
    expect(await repo.list()).toHaveLength(0);
  });
});