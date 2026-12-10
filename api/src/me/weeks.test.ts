import { describe, expect, it } from "vitest";
import { weekStart, weekStats, type DayCount } from "./weeks.js";

const one = (...days: string[]): DayCount[] => days.map((day) => ({ day, sessions: 1 }));

describe("weekStart", () => {
  it("keeps a Monday as its own week start", () => {
    expect(weekStart("2026-12-07")).toBe("2026-12-07");
  });

  it("puts a Sunday in the week that began six days earlier", () => {
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
  });

  it("gives every day from Monday to Sunday the same start", () => {
    const week = ["07", "08", "09", "10", "11", "12", "13"].map((d) => weekStart(`2026-12-${d}`));
    expect(new Set(week)).toEqual(new Set(["2026-12-07"]));
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
  });

  it("crosses a month, a year and a leap day", () => {
    expect(weekStart("2027-01-01")).toBe("2026-12-28");
    expect(weekStart("2027-01-03")).toBe("2026-12-28");
    expect(weekStart("2027-01-04")).toBe("2027-01-04");
    expect(weekStart("2024-02-29")).toBe("2024-02-26");
    expect(weekStart("2024-03-03")).toBe("2024-02-26");
  });

  it("is not moved by the Sundays the clocks change", () => {
    expect(weekStart("2026-03-08")).toBe("2026-03-02");
    expect(weekStart("2026-03-09")).toBe("2026-03-09");
    expect(weekStart("2026-11-01")).toBe("2026-10-26");
    expect(weekStart("2026-11-02")).toBe("2026-11-02");
  });
});

describe("weekStats", () => {
  it("answers zeros and this week's Monday and Sunday for a lifter with no sessions", () => {
    expect(weekStats("2026-12-09", [])).toEqual({
      week_start: "2026-12-07",
      week_end: "2026-12-13",
      sessions_this_week: 0,
      streak_weeks: 0,
    });
  });

  it("puts Sunday night and Monday morning in different weeks", () => {
    // Monday with only last night's session: nothing this week yet, the streak still stands
    expect(weekStats("2026-12-07", one("2026-12-06"))).toMatchObject({
      week_start: "2026-12-07",
      sessions_this_week: 0,
      streak_weeks: 1,
    });
    expect(weekStats("2026-12-07", one("2026-12-07", "2026-12-06"))).toMatchObject({
      sessions_this_week: 1,
      streak_weeks: 2,
    });
  });

  it("counts Monday and Sunday of one week together, and two sessions on one day", () => {
    const days = [
      { day: "2026-12-13", sessions: 2 },
      { day: "2026-12-07", sessions: 1 },
    ];
    expect(weekStats("2026-12-13", days)).toMatchObject({
      week_start: "2026-12-07",
      week_end: "2026-12-13",
      sessions_this_week: 3,
      streak_weeks: 1,
    });
  });

  it("keeps the streak through a week that has no session yet, until that week is over", () => {
    const days = one("2026-12-04", "2026-11-27", "2026-11-20");
    // any day of the week after the last session
    expect(weekStats("2026-12-07", days)).toMatchObject({ sessions_this_week: 0, streak_weeks: 3 });
    expect(weekStats("2026-12-13", days)).toMatchObject({ sessions_this_week: 0, streak_weeks: 3 });
    // the Monday after a whole week was missed
    expect(weekStats("2026-12-14", days)).toMatchObject({
      week_start: "2026-12-14",
      sessions_this_week: 0,
      streak_weeks: 0,
    });
  });

  it("ends the streak at a skipped week", () => {
    expect(weekStats("2026-12-09", one("2026-12-08", "2026-11-25", "2026-11-18"))).toMatchObject({
      sessions_this_week: 1,
      streak_weeks: 1,
    });
    expect(weekStats("2026-12-09", one("2026-11-25", "2026-11-18"))).toMatchObject({
      sessions_this_week: 0,
      streak_weeks: 0,
    });
  });

  it("carries a streak across the new year", () => {
    expect(weekStats("2027-01-05", one("2027-01-04", "2027-01-03", "2026-12-26"))).toEqual({
      week_start: "2027-01-04",
      week_end: "2027-01-10",
      sessions_this_week: 1,
      streak_weeks: 3,
    });
  });

  it("counts three sessions a week for six weeks as a streak of six, then seven", () => {
    // Wednesday, Friday and Sunday from Oct 28 through Dec 6
    const days: DayCount[] = [];
    for (let week = 0; week < 6; week++) {
      for (const offset of [0, 2, 4]) {
        const day = new Date(Date.UTC(2026, 9, 28 + week * 7 + offset)).toISOString().slice(0, 10);
        days.push({ day, sessions: 1 });
      }
    }
    expect(days[0].day).toBe("2026-10-28");
    expect(days.at(-1)?.day).toBe("2026-12-06");
    expect(weekStats("2026-12-09", days)).toMatchObject({ sessions_this_week: 0, streak_weeks: 6 });
    expect(weekStats("2026-12-09", [...days, ...one("2026-12-09")])).toMatchObject({
      sessions_this_week: 1,
      streak_weeks: 7,
    });
  });

  it("does not care what order the days come in", () => {
    expect(weekStats("2026-12-09", one("2026-11-30", "2026-12-08", "2026-11-29"))).toMatchObject({
      sessions_this_week: 1,
      streak_weeks: 3,
    });
  });

  it("ignores a session dated after this week", () => {
    // rows seeded from a laptop can be dated ahead of the database clock
    expect(weekStats("2026-12-09", one("2026-12-15", "2026-12-08"))).toMatchObject({
      sessions_this_week: 1,
      streak_weeks: 1,
    });
  });
});
