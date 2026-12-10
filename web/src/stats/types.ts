export type WeekStats = {
  timezone: string;
  week_start: string;
  week_end: string;
  sessions_this_week: number;
  streak_weeks: number;
};

// The zone the device is set to, so the API cuts weeks at this lifter's midnight.
// Undefined on the rare browser that cannot say; the API then uses the zone it has.
export function browserZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

// Encoded because a zone such as "Etc/GMT+5" has a plus sign, which would arrive as a space.
export const statsPath = (zone: string | undefined) =>
  zone ? `/me/stats?tz=${encodeURIComponent(zone)}` : "/me/stats";

// "Mon 7 to Sun 13" from "2026-12-07" and "2026-12-13". Weeks always run Monday to Sunday,
// and the days are read off the strings so no time zone can move them.
export const weekRange = (start: string, end: string) =>
  `Mon ${Number(start.slice(8))} to Sun ${Number(end.slice(8))}`;

// The one line under the two figures: where the streak stands and what keeps it going.
export function streakLine(s: Pick<WeekStats, "sessions_this_week" | "streak_weeks">): string {
  if (s.sessions_this_week > 0) {
    return s.streak_weeks > 1
      ? `${s.streak_weeks} weeks in a row with a workout.`
      : "First week of a new streak.";
  }
  return s.streak_weeks > 0
    ? "Finish a workout by Sunday to keep the streak going."
    : "No streak yet. Finish a workout this week to start one.";
}
