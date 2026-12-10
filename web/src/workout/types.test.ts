import { describe, expect, it } from "vitest";
import { groupByExercise, startedLabel, usesBarbell, type WorkoutSet } from "./types";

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

describe("usesBarbell", () => {
  it("goes by the library's equipment when there is one", () => {
    expect(usesBarbell({ id: "a", name: "Romanian Deadlift", equipment: "barbell" })).toBe(true);
    expect(usesBarbell({ id: "b", name: "Power Clean", equipment: "Barbell" })).toBe(true);
    // a name with the word in it does not outvote the equipment
    expect(usesBarbell({ id: "c", name: "EZ Barbell Curl", equipment: "e-z curl bar" })).toBe(
      false,
    );
    expect(usesBarbell({ id: "d", name: "Smith Machine Squat", equipment: "machine" })).toBe(false);
  });

  it("falls back to the name when the equipment is not known", () => {
    expect(usesBarbell({ id: "a", name: "Barbell Squat" })).toBe(true);
    expect(usesBarbell({ id: "b", name: "Barbell Squat", equipment: null })).toBe(true);
    expect(usesBarbell({ id: "c", name: "Bench Dips" })).toBe(false);
  });
});

describe("groupByExercise", () => {
  it("carries the equipment so a reopened lift keeps its plate line", () => {
    const set = {
      id: "s1",
      exercise_id: "Romanian_Deadlift",
      exercise_name: "Romanian Deadlift",
      exercise_equipment: "barbell",
    } as WorkoutSet;
    expect(groupByExercise([set])[0].exercise).toEqual({
      id: "Romanian_Deadlift",
      name: "Romanian Deadlift",
      equipment: "barbell",
    });
  });
});
