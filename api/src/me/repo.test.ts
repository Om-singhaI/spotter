import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

vi.mock("../db.js", () => ({ sql: vi.fn() }));

import { sql } from "../db.js";
import { saveTimezone, sessionDays } from "./repo.js";

const USER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// The driver is called as a tagged template: the pieces of text, then the values between them.
const query = sql as unknown as Mock<
  (text: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>
>;
const fromRoot = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const squash = (text: string) => text.replace(/\s+/g, " ").trim();

beforeEach(() => {
  query.mockReset();
});

describe("saveTimezone", () => {
  it("stores the zone, with the name in case this makes the profile", async () => {
    query.mockResolvedValue([]);
    await expect(saveTimezone(USER_ID, "Ben", "America/Chicago")).resolves.toBe(true);
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0].slice(1)).toEqual([USER_ID, "Ben", "America/Chicago"]);
  });

  it("is false when Postgres does not know the zone", async () => {
    const unknown = new Error('time zone "Mars/Olympus_Mons" not recognized');
    query.mockRejectedValue(Object.assign(unknown, { code: "22023" }));
    await expect(saveTimezone(USER_ID, "Ben", "Mars/Olympus_Mons")).resolves.toBe(false);
  });

  it("lets any other failure through", async () => {
    const noSuchUser = Object.assign(new Error("violates foreign key constraint"), {
      code: "23503",
    });
    query.mockRejectedValue(noSuchUser);
    await expect(saveTimezone(USER_ID, "Ben", "America/Chicago")).rejects.toBe(noSuchUser);
  });
});

describe("sessionDays", () => {
  // CI has no database, so the rules that live in this statement (the caller's workouts only,
  // finished ones only, the first set, the lifter's zone) are proved by supabase/smoke.sql.
  // That proof only counts while all three places hold the same text.
  it("sends the statement the docs show and the smoke test runs, for the caller alone", async () => {
    const row = { timezone: "America/Chicago", today: "2026-12-09", days: [] };
    query.mockResolvedValue([row]);
    await expect(sessionDays(USER_ID)).resolves.toBe(row);

    const [text, ...values] = query.mock.calls[0];
    expect(values).toEqual([USER_ID, USER_ID]);
    const sent = squash(text.join("$1"));
    const documented = /-- prepare session_days\(uuid\)\s+-- \$1 user_id\s+([^;]+);/.exec(
      fromRoot("docs/database.md"),
    );
    const smoked = /\sprepare session_days\(uuid\) as\s+([^;]+);/.exec(
      fromRoot("supabase/smoke.sql"),
    );
    expect(squash(documented?.[1] ?? "not in docs/database.md")).toBe(sent);
    expect(squash(smoked?.[1] ?? "not in supabase/smoke.sql")).toBe(sent);
  });
});
