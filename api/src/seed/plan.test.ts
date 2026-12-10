import { describe, expect, it } from "vitest";
import { historyStart, liftIds, mates, presenter, sessions, type Habit } from "./plan.js";

const DAY = 86400000;
const HOUR = 3600000;
const MINUTE = 60000;

// Wall clock times, so each case means the same in whatever zone the tests run: a morning,
// the minutes around midnight, and dates whose six weeks cross a clock change.
const clocks = [
  new Date(2026, 11, 11, 10, 0),
  new Date(2026, 11, 11, 0, 1),
  new Date(2026, 11, 10, 23, 59),
  new Date(2026, 10, 3, 9, 30),
  new Date(2026, 2, 20, 14, 15),
];
const demoMorning = clocks[0];

const byName = (name: string) => mates.find((m) => m.name === name)!;

// whole days between the day a session was on and today
function daysAgo(habit: Habit, now: Date): number[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return sessions(habit, now).map((s) => {
    const d = s.startedAt;
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    return Math.round((today - day) / DAY);
  });
}

// sessions whose first set is newer than a point in the past
function since(habit: Habit, now: Date, ms: number): number {
  return sessions(habit, now).filter((s) => s.sets[0].performedAt.getTime() > now.getTime() - ms)
    .length;
}

describe("the presenter's plan", () => {
  it("is what the seed has always written", () => {
    const start = new Date(2026, 9, 30, 18, 0);
    expect(historyStart(presenter, demoMorning)).toEqual(start);
    const plan = sessions(presenter, demoMorning);
    expect(plan.map((s) => (s.startedAt.getTime() - start.getTime()) / DAY)).toEqual([
      0, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25, 28, 30, 32, 35, 37, 39,
    ]);
    for (const s of plan) {
      expect(s.finishedAt.getTime() - s.startedAt.getTime()).toBe(55 * MINUTE);
      expect(s.sets.map((x) => (x.performedAt.getTime() - s.startedAt.getTime()) / MINUTE)).toEqual(
        [2, 5, 8, 11, 14, 17],
      );
      expect(s.sets.map((x) => x.reps)).toEqual(
        s.sets[3].exerciseId === "Bent_Over_Barbell_Row" ? [5, 5, 6, 8, 8, 9] : [5, 5, 6, 5, 5, 6],
      );
    }
    expect(plan[0].sets.map((x) => x.exerciseId)).toEqual([
      "Barbell_Squat",
      "Barbell_Squat",
      "Barbell_Squat",
      "Barbell_Bench_Press_-_Medium_Grip",
      "Barbell_Bench_Press_-_Medium_Grip",
      "Barbell_Bench_Press_-_Medium_Grip",
    ]);
    // squat, deadlift, squat each week, then bench, row, press; week four repeats week three
    expect(plan.map((s) => s.sets[0].weightLb)).toEqual([
      135, 185, 135, 140, 195, 140, 145, 205, 145, 145, 205, 145, 155, 225, 155, 160, 235, 160,
    ]);
    expect(plan.map((s) => s.sets[5].weightLb)).toEqual([
      95, 95, 65, 100, 100, 67.5, 105, 105, 70, 105, 105, 70, 115, 115, 75, 120, 120, 77.5,
    ]);
    expect(liftIds(presenter)).toEqual([
      "Barbell_Squat",
      "Barbell_Bench_Press_-_Medium_Grip",
      "Barbell_Deadlift",
      "Bent_Over_Barbell_Row",
      "Barbell_Shoulder_Press",
    ]);
  });
});

describe("the squad mates", () => {
  it("are four made up accounts, two who share their numbers and two who do not", () => {
    expect(mates).toHaveLength(4);
    expect(new Set(mates.map((m) => m.id)).size).toBe(4);
    for (const m of mates) {
      expect(m.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(m.email).toMatch(/^[a-z]+@[a-z-]+\.invalid$/);
      expect(m.name).toMatch(/^[A-Z][a-z]+$/);
    }
    expect(mates.filter((m) => m.shareNumbers)).toHaveLength(2);
  });

  it("each train on the days their habit says", () => {
    expect(daysAgo(byName("Maya"), demoMorning)).toEqual([
      40, 39, 37, 36, 33, 32, 30, 29, 26, 25, 23, 22, 19, 18, 16, 15, 12, 11, 9, 8, 5, 4, 2, 1,
    ]);
    // nothing in the third week
    expect(daysAgo(byName("Diego"), demoMorning)).toEqual([
      40, 38, 36, 33, 31, 29, 19, 17, 15, 12, 10, 8, 5, 3, 1,
    ]);
    // new two weeks ago, so lifting what a first week starts at
    expect(daysAgo(byName("Sam"), demoMorning)).toEqual([12, 10, 9, 5, 3, 2]);
    expect(sessions(byName("Sam"), demoMorning)[0].sets[0].weightLb).toBe(95);
    expect(daysAgo(byName("Priya"), demoMorning)).toEqual([37, 30, 23, 16, 9, 2]);
    // each at their own hour, counted from six weeks back
    expect(mates.map((m) => historyStart(m, demoMorning))).toEqual(
      [7, 17, 20, 12].map((hour) => new Date(2026, 9, 30, hour, 0)),
    );
  });

  it("have clearly different session counts in the leaderboard's 28 days, at any hour", () => {
    // The board counts from local midnight 27 days back in each member's own zone. Wherever
    // that is, it lies between these two points, so equal counts mean one answer everywhere.
    for (const now of clocks) {
      const counts = mates.map((m) => [
        m.name,
        since(m, now, 27 * DAY - 2 * HOUR),
        since(m, now, 28 * DAY + 2 * HOUR),
      ]);
      expect(counts).toEqual([
        ["Maya", 16, 16],
        ["Diego", 9, 9],
        ["Sam", 6, 6],
        ["Priya", 4, 4],
      ]);
    }
  });

  it("have trained in the last three days, sharers and non sharers alike", () => {
    for (const now of clocks) {
      const fresh = mates.filter((m) => since(m, now, 3 * DAY) > 0);
      expect(fresh.map((m) => m.name)).toEqual(["Maya", "Diego", "Sam", "Priya"]);
      expect(mates.reduce((n, m) => n + since(m, now, 3 * DAY), 0)).toBeGreaterThanOrEqual(5);
    }
  });

  it("lift their own weights, on the plate grid, a little more each week", () => {
    const starts = mates.flatMap((m) => [
      ...new Set(m.split.flatMap((s) => s.lifts.map((l) => `${l.id} ${l.startLb}`))),
    ]);
    expect(new Set(starts).size).toBe(starts.length);
    for (const m of mates) {
      const all = sessions(m, demoMorning).flatMap((s) => s.sets);
      for (const id of liftIds(m)) {
        const weights = all.filter((x) => x.exerciseId === id).map((x) => x.weightLb);
        for (const w of weights) {
          expect(w % 5).toBe(0);
          expect(w).toBeGreaterThanOrEqual(45);
        }
        expect(weights).toEqual([...weights].sort((a, b) => a - b));
        expect(weights.at(-1)! - weights[0]).toBeGreaterThanOrEqual(5);
        expect(weights.at(-1)! - weights[0]).toBeLessThanOrEqual(50);
      }
    }
  });
});

describe("sessions", () => {
  const everyone = [presenter, ...mates];

  it("dates nothing in the future", () => {
    for (const now of clocks) {
      for (const habit of everyone) {
        let last = 0;
        for (const s of sessions(habit, now)) {
          expect(s.startedAt.getTime()).toBeGreaterThan(last);
          expect(s.sets[0].performedAt.getTime()).toBeGreaterThan(s.startedAt.getTime());
          expect(s.sets.at(-1)!.performedAt.getTime()).toBeLessThan(s.finishedAt.getTime());
          expect(s.finishedAt.getTime()).toBeLessThanOrEqual(now.getTime());
          last = s.finishedAt.getTime();
        }
      }
    }
  });

  it("leaves out a session that has not finished yet", () => {
    // day 7 of the last week is today
    const today: Habit = { hour: 18, split: [{ day: 7, lifts: presenter.split[0].lifts }] };
    const noon = new Date(2026, 11, 11, 12, 0);
    const finishes = historyStart(today, noon).getTime() + 42 * DAY + 55 * MINUTE;
    expect(sessions(today, new Date(finishes - 1))).toHaveLength(5);
    expect(sessions(today, new Date(finishes))).toHaveLength(6);
  });

  it("plans the same thing for the same now, and leaves now alone", () => {
    for (const habit of everyone) {
      const now = new Date(demoMorning);
      const once = sessions(habit, now);
      expect(now).toEqual(demoMorning);
      expect(sessions(habit, new Date(demoMorning))).toEqual(once);
      expect(JSON.stringify(sessions(habit, new Date(demoMorning)))).toBe(JSON.stringify(once));
    }
  });
});
