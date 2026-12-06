import { describe, expect, it } from "vitest";
import { computeReorderedIds, POSITION_STEP } from "./tasks.service.js";

describe("computeReorderedIds", () => {
  it("moves an existing task within the same column and reindexes by POSITION_STEP", () => {
    const result = computeReorderedIds(["a", "b", "c"], "c", 0);
    expect(result).toEqual([
      { id: "c", position: 0 },
      { id: "a", position: POSITION_STEP },
      { id: "b", position: 2 * POSITION_STEP },
    ]);
  });

  it("inserts a task from another column and clamps out-of-range positions", () => {
    const result = computeReorderedIds(["a", "b"], "x", 99);
    expect(result).toEqual([
      { id: "a", position: 0 },
      { id: "b", position: POSITION_STEP },
      { id: "x", position: 2 * POSITION_STEP },
    ]);

    const front = computeReorderedIds(["a", "b"], "x", -5);
    expect(front[0]).toEqual({ id: "x", position: 0 });
  });
});
