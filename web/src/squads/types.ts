export type SquadSummary = {
  id: string;
  name: string;
  member_count: number;
  is_owner: boolean;
  joined_at: string;
};

export type SquadHeader = {
  id: string;
  name: string;
  join_code: string;
  created_at: string;
  is_owner: boolean;
  member_count: number;
};

export type SquadMember = {
  user_id: string;
  display_name: string;
  joined_at: string;
  is_me: boolean;
  is_owner: boolean;
  last_workout_at: string | null;
  workouts_7d: number;
  records_7d: number;
};

export type SquadDetail = { squad: SquadHeader; members: SquadMember[] };

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

// The letter for a member's square: the first character of the name, whatever the script.
export const initial = (name: string) => Array.from(name.trim())[0] ?? "?";

// "Oct 12": the local month and day, for a line like "Joined Oct 12".
export const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const DAY = 24 * 60 * 60 * 1000;

// "today", "yesterday", "3 days ago", "2 weeks ago": counted in local calendar days, so a
// session at 11pm still reads as yesterday the next morning.
export function relativeDay(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(then)) / DAY);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}
