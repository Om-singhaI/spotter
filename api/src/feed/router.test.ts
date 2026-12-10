import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { SignJWT } from "jose";

vi.mock("./repo.js", () => ({ squadFeed: vi.fn() }));

import { app } from "../app.js";
import * as repo from "./repo.js";
import { feedVersion } from "./router.js";

const secret = new TextEncoder().encode("test-secret-that-is-at-least-32-characters-long");
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SQUAD_ID = "11111111-1111-4111-8111-111111111111";
const path = `/squads/${SQUAD_ID}/feed`;

// Ben shares his numbers, Ana does not: the repo has already left hers out.
const benRecord: repo.FeedEvent = {
  id: "record:dddddddd-0000-4000-8000-000000000012",
  type: "record",
  occurred_at: new Date("2026-12-10T15:04:05.123Z"),
  user_id: OTHER_ID,
  display_name: "Ben",
  is_me: false,
  exercise_name: "Barbell Squat",
  kinds: ["max_e1rm", "max_weight"],
  weight_kg: 102.058,
  reps: 5,
};
const anaWorkout: repo.FeedEvent = {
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
};
const anaRecord: repo.FeedEvent = {
  id: "record:dddddddd-0000-4000-8000-000000000005",
  type: "record",
  occurred_at: new Date("2026-12-10T14:41:10.500Z"),
  user_id: USER_ID,
  display_name: "Ana",
  is_me: true,
  exercise_name: "Barbell Bench Press - Medium Grip",
  kinds: ["max_e1rm", "max_reps_at_weight"],
  weight_kg: null,
  reps: null,
};
const feed: repo.SquadFeed = { unit: "lb", events: [benRecord, anaWorkout, anaRecord] };

let auth = "";
beforeEach(async () => {
  vi.clearAllMocks();
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(USER_ID)
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(secret);
  auth = `Bearer ${token}`;
});

describe("squad feed", () => {
  it("needs a login", async () => {
    expect((await request(app).get(path)).status).toBe(401);
    expect(repo.squadFeed).not.toHaveBeenCalled();
  });

  it("refuses an id that is not a uuid without touching the database", async () => {
    const res = await request(app).get("/squads/not-a-uuid/feed").set("Authorization", auth);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "bad squad id" });
    expect(repo.squadFeed).not.toHaveBeenCalled();
  });

  it("answers 404 in the roster's words when the caller is not a member", async () => {
    vi.mocked(repo.squadFeed).mockResolvedValueOnce(null);
    const res = await request(app).get(path).set("Authorization", auth);
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "no squad with that id" });
    expect(repo.squadFeed).toHaveBeenCalledWith(USER_ID, SQUAD_ID);
  });

  it("returns the events as the repo shaped them, with a version and the caller's unit", async () => {
    vi.mocked(repo.squadFeed).mockResolvedValueOnce(feed);
    const res = await request(app).get(path).set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(["events", "unit", "version"]);
    expect(res.body.version).toMatch(/^[A-Za-z0-9_-]{16}$/);
    expect(res.body.unit).toBe("lb");
    expect(res.body.events).toEqual([
      { ...benRecord, occurred_at: "2026-12-10T15:04:05.123Z" },
      { ...anaWorkout, occurred_at: "2026-12-10T14:58:41.007Z" },
      { ...anaRecord, occurred_at: "2026-12-10T14:41:10.500Z" },
    ]);
    // a record from a member who does not share says what happened and no number
    expect(res.body.events[2]).toMatchObject({
      kinds: ["max_e1rm", "max_reps_at_weight"],
      weight_kg: null,
      reps: null,
    });
    // a finished workout is a name and a time
    expect(res.body.events[1]).toMatchObject({
      exercise_name: null,
      kinds: null,
      weight_kg: null,
      reps: null,
    });
  });

  it("answers 204 with no body while the caller already has the current version", async () => {
    vi.mocked(repo.squadFeed).mockResolvedValue(feed);
    const first = await request(app).get(path).set("Authorization", auth);
    const { version } = first.body;
    const same = await request(app).get(path).query({ since: version }).set("Authorization", auth);
    expect(same.status).toBe(204);
    expect(same.text).toBe("");
    expect(repo.squadFeed).toHaveBeenLastCalledWith(USER_ID, SQUAD_ID);

    // one more event: the old version no longer matches
    const newer: repo.FeedEvent = {
      ...anaWorkout,
      id: "workout:a3a3a3a3-0000-4000-8000-000000000003",
      occurred_at: new Date("2026-12-10T15:10:00.000Z"),
    };
    vi.mocked(repo.squadFeed).mockResolvedValue({ ...feed, events: [newer, ...feed.events] });
    const changed = await request(app)
      .get(path)
      .query({ since: version })
      .set("Authorization", auth);
    expect(changed.status).toBe(200);
    expect(changed.body.version).not.toBe(version);
    expect(changed.body.events).toHaveLength(4);
  });

  it("sends the full answer for a since it does not recognise", async () => {
    vi.mocked(repo.squadFeed).mockResolvedValue(feed);
    const version = feedVersion(feed);
    for (const query of ["since=garbage", "since=", `since=${version}&since=${version}`]) {
      const res = await request(app).get(`${path}?${query}`).set("Authorization", auth);
      expect(res.status).toBe(200);
      expect(res.body.version).toBe(version);
    }
  });
});

describe("feedVersion", () => {
  it("is the same for the same answer", () => {
    const copy: repo.SquadFeed = { unit: "lb", events: feed.events.map((e) => ({ ...e })) };
    expect(feedVersion(copy)).toBe(feedVersion(feed));
    expect(feedVersion(feed)).toHaveLength(16);
  });

  it("changes when a member starts sharing numbers", () => {
    const shared: repo.SquadFeed = {
      ...feed,
      events: [benRecord, anaWorkout, { ...anaRecord, weight_kg: 100, reps: 7 }],
    };
    expect(feedVersion(shared)).not.toBe(feedVersion(feed));
  });

  it("changes with the caller's unit", () => {
    expect(feedVersion({ ...feed, unit: "kg" })).not.toBe(feedVersion(feed));
  });

  it("changes when any one field of an event changes", () => {
    // every field of Ben's record with another value, a new name and a new time included
    const other: repo.FeedEvent = {
      id: "record:dddddddd-0000-4000-8000-000000000013",
      type: "workout",
      occurred_at: new Date("2026-12-10T15:04:06.123Z"),
      user_id: USER_ID,
      display_name: "Benjamin",
      is_me: true,
      exercise_name: "Front Squat",
      kinds: ["max_weight"],
      weight_kg: 100,
      reps: 6,
    };
    for (const [field, value] of Object.entries(other)) {
      const events = [{ ...benRecord, [field]: value }, anaWorkout, anaRecord];
      expect(feedVersion({ ...feed, events }), field).not.toBe(feedVersion(feed));
    }
  });
});
