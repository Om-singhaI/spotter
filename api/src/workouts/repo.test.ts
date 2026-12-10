import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";

// No test opens a real connection, so the driver is a stand in: these check what each
// history statement is sent and what is made of the rows that come back.
vi.mock("../db.js", () => ({ sql: vi.fn() }));

import { sql } from "../db.js";
import { completedWorkout, completedWorkouts } from "./repo.js";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORKOUT_ID = "11111111-1111-4111-8111-111111111111";
const query = sql as unknown as Mock<
  (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown[]>
>;

// The statement as it was sent, on one line, with $ wherever a value goes.
function sent() {
  const [strings, ...values] = query.mock.calls[0];
  return { text: strings.join("$").replace(/\s+/g, " "), values };
}

const entry = (day: number) => ({
  id: `00000000-0000-4000-8000-00000000000${day}`,
  started_at: new Date(Date.UTC(2026, 9, day, 10)),
  finished_at: new Date(Date.UTC(2026, 9, day, 11)),
  exercise_count: 1,
  set_count: 3,
  record_count: 0,
  volume_kg: 1500,
});

beforeEach(() => {
  query.mockReset();
});

describe("completedWorkouts", () => {
  it("asks for one row past the page and uses it only to say there is more", async () => {
    query.mockResolvedValueOnce([entry(3), entry(2), entry(1)]);
    const page = await completedWorkouts(USER_ID, 2, 40);
    expect(page).toEqual({ workouts: [entry(3), entry(2)], has_more: true });
    expect(sent().values).toEqual([USER_ID, 3, 40]);
  });

  it("says there is no further page when the extra row does not come back", async () => {
    query.mockResolvedValueOnce([entry(2), entry(1)]);
    expect(await completedWorkouts(USER_ID, 2, 0)).toEqual({
      workouts: [entry(2), entry(1)],
      has_more: false,
    });
    query.mockResolvedValueOnce([]);
    expect(await completedWorkouts(USER_ID, 2, 2)).toEqual({ workouts: [], has_more: false });
  });

  it("lists only the caller's finished workouts and leaves warmups out of the volume", async () => {
    query.mockResolvedValueOnce([]);
    await completedWorkouts(USER_ID, 20, 0);
    const { text } = sent();
    expect(text).toContain("where user_id = $ and finished_at is not null");
    expect(text).toContain(
      "where v.workout_id = w.id and v.user_id = w.user_id and not v.is_warmup",
    );
  });

  // Finish and the delete of the last set can overlap and leave a finished workout empty.
  // Streaks, the leaderboard and the feed do not count it, so history must not list it, and
  // it has to go before the page is cut or a page would come back short.
  it("leaves out a finished workout with no sets before it cuts the page", async () => {
    query.mockResolvedValueOnce([]);
    await completedWorkouts(USER_ID, 20, 0);
    expect(sent().text).toContain(
      "from public.workouts where user_id = $ and finished_at is not null " +
        "and exists (select 1 from public.workout_sets x where x.workout_id = workouts.id) " +
        "order by started_at desc, id desc limit $ offset $ ) w",
    );
  });
});

describe("completedWorkout", () => {
  it("looks only among the caller's finished workouts", async () => {
    const workout = { id: WORKOUT_ID, started_at: new Date(), finished_at: new Date() };
    query.mockResolvedValueOnce([workout]);
    expect(await completedWorkout(USER_ID, WORKOUT_ID)).toEqual(workout);
    const { text, values } = sent();
    expect(text).toContain("where id = $ and user_id = $ and finished_at is not null");
    expect(values).toEqual([WORKOUT_ID, USER_ID]);
  });

  it("does not open a finished workout that has no sets", async () => {
    query.mockResolvedValueOnce([]);
    await completedWorkout(USER_ID, WORKOUT_ID);
    expect(sent().text).toContain(
      "where id = $ and user_id = $ and finished_at is not null " +
        "and exists (select 1 from public.workout_sets x where x.workout_id = workouts.id)",
    );
  });

  it("gives null when there is no such workout", async () => {
    query.mockResolvedValueOnce([]);
    expect(await completedWorkout(USER_ID, WORKOUT_ID)).toBeNull();
  });
});
