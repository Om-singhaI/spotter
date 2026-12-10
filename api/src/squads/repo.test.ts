import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sql } from "../db.js";
import { leaderboardRows } from "./repo.js";

// No database: the driver is a stand in that keeps what it was asked to run.
vi.mock("../db.js", () => ({ sql: vi.fn() }));

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SQUAD_ID = "eeeeeeee-0000-4000-8000-00000000000e";

type Tag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>;
const db = vi.mocked(sql as unknown as Tag);

const fromRoot = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");

// comments out, one space between words, no closing semicolon
const flat = (text: string) =>
  text.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().replace(/;$/, "");

// the sql block under the Leaderboard heading in docs/database.md
const documented = () =>
  flat(fromRoot("docs/database.md").split("### Leaderboard")[1].split("```sql")[1].split("```")[0]);

// section 3 of the smoke test, the one place the statement meets a real database
const smoked = () =>
  flat(fromRoot("supabase/smoke.sql").split("prepare leaderboard(uuid, uuid) as")[1].split(";")[0]);

// What leaderboardRows sent, written the way the docs write it: $1 for the squad, $2 for
// the caller and the day count as a plain number. A prepared statement declares its types,
// so the two casts the driver needs are not part of the documented text.
function sent(): string {
  const [strings, ...values] = db.mock.calls[0];
  const written = (value: unknown) =>
    value === SQUAD_ID ? "$1" : value === USER_ID ? "$2" : String(value);
  const text = strings.reduce((all, part, i) => all + written(values[i - 1]) + part);
  return flat(text.replace("$2::uuid", "$2").replace(/(\d+)::int\)::timestamp/, "$1)::timestamp"));
}

describe("leaderboardRows", () => {
  beforeEach(() => {
    db.mockReset();
  });

  it("sends the documented statement for this squad, this caller and 28 days", async () => {
    db.mockResolvedValueOnce([]);
    await leaderboardRows(USER_ID, SQUAD_ID);
    expect(db).toHaveBeenCalledTimes(1);
    expect(sent()).toBe(documented());
    // the membership check that makes an outsider read as 404 is in that text
    expect(sent()).toContain(
      "exists (select 1 from public.squad_members me where me.squad_id = $1 and me.user_id = $2)",
    );
  });

  it("is the statement the smoke test runs", () => {
    expect(smoked()).toBe(documented());
  });

  it("answers null when no row comes back: not a member, or no such squad", async () => {
    db.mockResolvedValueOnce([]);
    expect(await leaderboardRows(USER_ID, SQUAD_ID)).toBeNull();
    const rows = [{ user_id: USER_ID, display_name: "Ana", sessions: 2, records: 4 }];
    db.mockResolvedValueOnce(rows);
    expect(await leaderboardRows(USER_ID, SQUAD_ID)).toBe(rows);
  });
});
