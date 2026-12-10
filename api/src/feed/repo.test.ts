import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const sql = vi.hoisted(() => vi.fn());
vi.mock("../db.js", () => ({ sql }));

import { FEED_LIMIT, squadFeed, type FeedEvent } from "./repo.js";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SQUAD_ID = "eeeeeeee-0000-4000-8000-00000000000e";

// CI has no database, so nothing here runs SQL. These tests hold the text the API sends to
// the text that supabase/smoke.sql runs and checks on a real database, because this is the
// only statement that decides whether one member sees another's weight.
const smoke = readFileSync(new URL("../../../supabase/smoke.sql", import.meta.url), "utf8");
const proven = /prepare squad_feed\(uuid, uuid, int\) as([^;]+);/.exec(smoke)?.[1] ?? "";

// Comment lines and line breaks do not count.
const tidy = (text: string) =>
  text
    .replace(/^\s*--.*$/gm, "")
    .replace(/\s+/g, " ")
    .trim();

// The statement one call sent, with each value written as the number the smoke file gives it.
function sent(call: unknown[]): string {
  const [parts, ...values] = call as [string[], ...unknown[]];
  const numbers = new Map<unknown, string>([
    [SQUAD_ID, "$1"],
    [USER_ID, "$2"],
    [FEED_LIMIT, "$3"],
  ]);
  return tidy(parts.reduce((text, part, i) => text + numbers.get(values[i - 1]) + part));
}

const events: FeedEvent[] = [
  {
    id: "workout:a2a2a2a2-0000-4000-8000-000000000002",
    type: "workout",
    occurred_at: new Date("2026-12-10T14:58:41.007Z"),
    user_id: USER_ID,
    display_name: "Ana",
    is_me: true,
    exercise_name: null,
    kinds: null,
    weight_kg: null,
    reps: null,
  },
];

beforeEach(() => {
  sql.mockReset();
});

describe("squadFeed", () => {
  it("reads the caller's own membership row first and stops there without one", async () => {
    sql.mockResolvedValueOnce([]);
    expect(await squadFeed(USER_ID, SQUAD_ID)).toBeNull();
    expect(sql).toHaveBeenCalledTimes(1);
    expect(sent(sql.mock.calls[0])).toBe(
      tidy(`
        select p.weight_unit
        from public.squad_members me
        join public.profiles p on p.id = me.user_id
        where me.squad_id = $1 and me.user_id = $2
      `),
    );
  });

  it("sends the statement the smoke test runs and returns its rows with the caller's unit", async () => {
    sql.mockResolvedValueOnce([{ weight_unit: "kg" }]).mockResolvedValueOnce(events);
    expect(await squadFeed(USER_ID, SQUAD_ID)).toEqual({ unit: "kg", events });
    expect(sql).toHaveBeenCalledTimes(2);
    // the API writes ::uuid after the caller's id; in the smoke file the prepare line names it
    expect(sent(sql.mock.calls[1]).replaceAll("$2::uuid", "$2")).toBe(tidy(proven));
  });
});
