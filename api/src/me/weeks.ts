// Week math for streaks. Every day here is a calendar date string, "2026-12-07", already in
// the lifter's own time zone: Postgres does that conversion, this file only counts.
export type DayCount = { day: string; sessions: number };

export type WeekStats = {
  week_start: string;
  week_end: string;
  sessions_this_week: number;
  streak_weeks: number;
};

const DAY_MS = 86_400_000;
// Noon UTC keeps the arithmetic clear of any clock change: these are dates, not instants.
const toMs = (day: string) => Date.parse(`${day}T12:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => toDay(toMs(day) + n * DAY_MS);

// The Monday that starts the week a day falls in. Weeks run Monday to Sunday.
export function weekStart(day: string): string {
  const weekday = new Date(toMs(day)).getUTCDay(); // 0 is Sunday
  return addDays(day, -((weekday + 6) % 7));
}

// Sessions in the week that holds today, and how many weeks in a row have at least one.
// A week with nothing in it yet does not break the streak until it is over, so the count
// runs back from this week when it has a session and from last week when it does not.
export function weekStats(today: string, days: DayCount[]): WeekStats {
  const thisWeek = weekStart(today);
  const perWeek = new Map<string, number>();
  for (const { day, sessions } of days) {
    const week = weekStart(day);
    perWeek.set(week, (perWeek.get(week) ?? 0) + sessions);
  }
  let week = perWeek.has(thisWeek) ? thisWeek : addDays(thisWeek, -7);
  let streak = 0;
  while (perWeek.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return {
    week_start: thisWeek,
    week_end: addDays(thisWeek, 6),
    sessions_this_week: perWeek.get(thisWeek) ?? 0,
    streak_weeks: streak,
  };
}
