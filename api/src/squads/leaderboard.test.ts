import { describe, expect, it } from "vitest";
import { LEADERBOARD_DAYS, rankLeaderboard, type LeaderboardRow } from "./leaderboard.js";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const D = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

const row = (over: Partial<LeaderboardRow>): LeaderboardRow => ({
  user_id: A,
  display_name: "Ana",
  joined_at: new Date("2026-11-01T10:00:00Z"),
  is_me: false,
  sessions: 0,
  records: 0,
  last_session_at: null,
  ...over,
});

const order = (rows: LeaderboardRow[]) => rankLeaderboard(rows).map((e) => e.user_id);

describe("rankLeaderboard", () => {
  it("covers four weeks", () => {
    expect(LEADERBOARD_DAYS).toBe(28);
  });

  it("puts the member with more sessions first, whatever the records say", () => {
    const rows = [
      row({ user_id: A, sessions: 2, records: 9 }),
      row({ user_id: B, sessions: 3, records: 0 }),
    ];
    expect(order(rows)).toEqual([B, A]);
  });

  it("breaks a tie on sessions by records", () => {
    const rows = [
      row({ user_id: A, sessions: 4, records: 1 }),
      row({ user_id: B, sessions: 4, records: 2 }),
    ];
    expect(order(rows)).toEqual([B, A]);
  });

  it("compares the counts as numbers, so ten beats nine", () => {
    const rows = [
      row({ user_id: A, sessions: 9 }),
      row({ user_id: B, sessions: 10 }),
      row({ user_id: C, sessions: 5, records: 9 }),
      row({ user_id: D, sessions: 5, records: 10 }),
    ];
    expect(order(rows)).toEqual([B, A, D, C]);
  });

  it("breaks a tie on sessions and records by who trained most recently", () => {
    const rows = [
      row({ user_id: A, sessions: 2, records: 1, last_session_at: null }),
      row({
        user_id: B,
        sessions: 2,
        records: 1,
        last_session_at: new Date("2026-12-01T22:00:00Z"),
      }),
      row({
        user_id: C,
        sessions: 2,
        records: 1,
        last_session_at: new Date("2026-12-08T23:10:00Z"),
      }),
    ];
    // the later session wins, and never having trained sorts below any date
    expect(order(rows)).toEqual([C, B, A]);
  });

  it("keeps roster order when nothing separates two members", () => {
    const rows = [
      row({ user_id: C, joined_at: new Date("2026-11-03T10:00:00Z") }),
      row({ user_id: B, joined_at: new Date("2026-11-02T10:00:00Z") }),
      row({ user_id: A, joined_at: new Date("2026-11-03T10:00:00Z") }),
    ];
    // the longest standing member first, then the smaller id
    expect(order(rows)).toEqual([B, A, C]);
  });

  it("gives the same order whatever order the rows arrive in", () => {
    const rows = [
      row({
        user_id: A,
        sessions: 3,
        records: 2,
        last_session_at: new Date("2026-12-05T10:00:00Z"),
      }),
      row({
        user_id: B,
        sessions: 3,
        records: 2,
        last_session_at: new Date("2026-12-06T10:00:00Z"),
      }),
      row({ user_id: C, sessions: 5 }),
      row({ user_id: D }),
    ];
    const expected = [C, B, A, D];
    expect(order(rows)).toEqual(expected);
    expect(order([...rows].reverse())).toEqual(expected);
    expect(order([rows[2], rows[0], rows[3], rows[1]])).toEqual(expected);
  });

  it("numbers the places 1 to n and leaves the input alone", () => {
    const rows = [
      row({ user_id: A, sessions: 1 }),
      row({ user_id: B, sessions: 1 }),
      row({ user_id: C, sessions: 7 }),
    ];
    const ranked = rankLeaderboard(rows);
    // two members level on everything still get their own place
    expect(ranked.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(rows.map((r) => r.user_id)).toEqual([A, B, C]);
    expect(rankLeaderboard([])).toEqual([]);
  });

  it("returns only what the page needs", () => {
    const leaky = {
      ...row({ is_me: true, sessions: 2, records: 1 }),
      weight_kg: 100,
    } as LeaderboardRow;
    const [entry] = rankLeaderboard([leaky]);
    // no joined_at, and a column the row picked up by mistake does not travel
    expect(Object.keys(entry).sort()).toEqual([
      "display_name",
      "is_me",
      "last_session_at",
      "rank",
      "records",
      "sessions",
      "user_id",
    ]);
    expect(entry).toMatchObject({ rank: 1, user_id: A, is_me: true, sessions: 2, records: 1 });
  });
});
