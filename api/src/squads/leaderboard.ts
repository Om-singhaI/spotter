// The board covers the member's local today and the 27 days before it.
export const LEADERBOARD_DAYS = 28;

// What the repo reads for one member: counts and times, never a weight.
export type LeaderboardRow = {
  user_id: string;
  display_name: string;
  joined_at: Date;
  is_me: boolean;
  sessions: number;
  records: number;
  last_session_at: Date | null;
};

export type LeaderboardEntry = {
  rank: number;
  user_id: string;
  display_name: string;
  is_me: boolean;
  sessions: number;
  records: number;
  last_session_at: Date | null;
};

// Someone who has never finished a session sorts below everyone who has.
const time = (d: Date | null) => (d ? d.getTime() : 0);

// Showing up comes first, then beating your own numbers, then who trained most recently.
// Anything still level falls back to roster order, so the result never depends on the order
// the rows arrive in. Each entry is built field by field: joined_at stays behind, and a
// column added to the row later cannot slip into the response.
export function rankLeaderboard(rows: LeaderboardRow[]): LeaderboardEntry[] {
  return [...rows]
    .sort(
      (a, b) =>
        b.sessions - a.sessions ||
        b.records - a.records ||
        time(b.last_session_at) - time(a.last_session_at) ||
        a.joined_at.getTime() - b.joined_at.getTime() ||
        (a.user_id < b.user_id ? -1 : a.user_id > b.user_id ? 1 : 0),
    )
    .map((r, i) => ({
      rank: i + 1,
      user_id: r.user_id,
      display_name: r.display_name,
      is_me: r.is_me,
      sessions: r.sessions,
      records: r.records,
      last_session_at: r.last_session_at,
    }));
}
