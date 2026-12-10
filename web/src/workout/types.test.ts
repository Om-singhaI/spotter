import { describe, expect, it } from "vitest";
import { startedLabel } from "./types";

describe("startedLabel", () => {
  const now = new Date(2026, 10, 11, 20, 0, 0);

  it("shows only the time for a workout started today", () => {
    const label = startedLabel(new Date(2026, 10, 11, 18, 10, 0).toISOString(), now);
    expect(label).toMatch(/6:10|18:10/);
    expect(label).not.toMatch(/Nov/);
  });

  it("adds the date for a workout left open from an earlier day", () => {
    const label = startedLabel(new Date(2026, 9, 31, 23, 14, 0).toISOString(), now);
    expect(label).toMatch(/Oct/);
    expect(label).toMatch(/31/);
    expect(label).toMatch(/11:14|23:14/);
  });
});
