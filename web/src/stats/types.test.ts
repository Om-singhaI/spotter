import { afterEach, describe, expect, it, vi } from "vitest";
import { browserZone, statsPath, streakLine, weekRange } from "./types";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("weekRange", () => {
  it("names the Monday and the Sunday by day of the month", () => {
    expect(weekRange("2026-12-07", "2026-12-13")).toBe("Mon 7 to Sun 13");
  });

  it("reads a week that runs into the next month", () => {
    expect(weekRange("2026-11-30", "2026-12-06")).toBe("Mon 30 to Sun 6");
    expect(weekRange("2026-12-28", "2027-01-03")).toBe("Mon 28 to Sun 3");
  });
});

describe("statsPath", () => {
  it("sends the zone encoded", () => {
    expect(statsPath("America/Indiana/Indianapolis")).toBe(
      "/me/stats?tz=America%2FIndiana%2FIndianapolis",
    );
    expect(statsPath("UTC")).toBe("/me/stats?tz=UTC");
  });

  it("keeps a plus sign from turning into a space", () => {
    expect(statsPath("Etc/GMT+5")).toBe("/me/stats?tz=Etc%2FGMT%2B5");
  });

  it("asks without a zone when the browser has none", () => {
    expect(statsPath(undefined)).toBe("/me/stats");
  });
});

describe("streakLine", () => {
  it("counts the weeks when this week already has a session", () => {
    expect(streakLine({ sessions_this_week: 2, streak_weeks: 7 })).toBe(
      "7 weeks in a row with a workout.",
    );
    expect(streakLine({ sessions_this_week: 1, streak_weeks: 2 })).toBe(
      "2 weeks in a row with a workout.",
    );
  });

  it("marks the first week of a streak", () => {
    expect(streakLine({ sessions_this_week: 1, streak_weeks: 1 })).toBe(
      "First week of a new streak.",
    );
  });

  it("says what keeps a streak alive when this week is still empty", () => {
    expect(streakLine({ sessions_this_week: 0, streak_weeks: 6 })).toBe(
      "Finish a workout by Sunday to keep the streak going.",
    );
    expect(streakLine({ sessions_this_week: 0, streak_weeks: 1 })).toBe(
      "Finish a workout by Sunday to keep the streak going.",
    );
  });

  it("invites a first session when there is no streak", () => {
    expect(streakLine({ sessions_this_week: 0, streak_weeks: 0 })).toBe(
      "No streak yet. Finish a workout this week to start one.",
    );
  });
});

describe("browserZone", () => {
  it("reports the zone the device is set to", () => {
    const zone = browserZone();
    expect(typeof zone).toBe("string");
    expect(zone).not.toBe("");
  });

  it("is undefined when the browser cannot say", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
      throw new RangeError("no zones here");
    });
    expect(browserZone()).toBeUndefined();
  });

  it("is undefined when the browser answers with nothing", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
      () => ({ resolvedOptions: () => ({ timeZone: "" }) }) as unknown as Intl.DateTimeFormat,
    );
    expect(browserZone()).toBeUndefined();
  });
});
