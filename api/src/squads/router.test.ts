import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { SignJWT } from "jose";

vi.mock("./repo.js", () => ({
  createSquad: vi.fn(),
  joinByCode: vi.fn(),
  listSquads: vi.fn(async () => []),
  squadDetail: vi.fn(),
  leaderboardRows: vi.fn(),
  leaveSquad: vi.fn(),
}));

vi.mock("../me/repo.js", () => ({
  ensureProfile: vi.fn(async (id: string, name: string) => ({
    id,
    display_name: name,
    weight_unit: "lb",
    share_numbers: false,
  })),
}));

import { app } from "../app.js";
import { ensureProfile } from "../me/repo.js";
import { resetAttempts } from "./attempts.js";
import * as repo from "./repo.js";

const secret = new TextEncoder().encode("test-secret-that-is-at-least-32-characters-long");
const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SQUAD_ID = "11111111-1111-4111-8111-111111111111";
const CODE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const created = {
  id: SQUAD_ID,
  name: "Purdue Iron",
  join_code: "ABC234",
  created_at: new Date("2026-11-05T10:00:00Z"),
};

let auth = "";
beforeEach(async () => {
  vi.clearAllMocks();
  resetAttempts();
  vi.mocked(repo.listSquads).mockResolvedValue([]);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(USER_ID)
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(secret);
  auth = `Bearer ${token}`;
});

describe("squads", () => {
  it("every route needs a login", async () => {
    expect((await request(app).get("/squads")).status).toBe(401);
    expect((await request(app).post("/squads").send({ name: "x" })).status).toBe(401);
    expect((await request(app).post("/squads/join").send({ code: "ABC234" })).status).toBe(401);
    expect((await request(app).get(`/squads/${SQUAD_ID}`)).status).toBe(401);
    expect((await request(app).get(`/squads/${SQUAD_ID}/leaderboard`)).status).toBe(401);
    expect((await request(app).delete(`/squads/${SQUAD_ID}/members/me`)).status).toBe(401);
    expect(repo.createSquad).not.toHaveBeenCalled();
  });

  it("creates a squad with a generated code after making sure the profile exists", async () => {
    vi.mocked(repo.createSquad).mockResolvedValue(created);
    const res = await request(app)
      .post("/squads")
      .set("Authorization", auth)
      .send({ name: "  Purdue Iron  " });
    expect(res.status).toBe(201);
    expect(res.body.squad).toMatchObject({
      id: SQUAD_ID,
      name: "Purdue Iron",
      join_code: "ABC234",
    });
    expect(ensureProfile).toHaveBeenCalledWith(USER_ID, expect.any(String));
    expect(repo.createSquad).toHaveBeenCalledWith(
      USER_ID,
      "Purdue Iron",
      expect.stringMatching(CODE),
    );
    expect(vi.mocked(ensureProfile).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(repo.createSquad).mock.invocationCallOrder[0],
    );
  });

  it("draws a new code when the first one collides", async () => {
    vi.mocked(repo.createSquad).mockResolvedValueOnce(null).mockResolvedValueOnce(created);
    const res = await request(app).post("/squads").set("Authorization", auth).send({ name: "x" });
    expect(res.status).toBe(201);
    const codes = vi.mocked(repo.createSquad).mock.calls.map((c) => c[2]);
    expect(codes).toHaveLength(2);
    expect(codes[0]).not.toBe(codes[1]);
  });

  it("gives up after five collisions", async () => {
    vi.mocked(repo.createSquad).mockResolvedValue(null);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(app).post("/squads").set("Authorization", auth).send({ name: "x" });
    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(repo.createSquad).toHaveBeenCalledTimes(5);
  });

  it("refuses a bad squad name without touching the database", async () => {
    for (const body of [{ name: "" }, { name: "   " }, { name: "x".repeat(61) }, {}, { name: 3 }]) {
      const res = await request(app).post("/squads").set("Authorization", auth).send(body);
      expect(res.status).toBe(400);
    }
    expect(repo.createSquad).not.toHaveBeenCalled();
    expect(ensureProfile).not.toHaveBeenCalled();
  });

  it("joins by a code as typed, 201 the first time and 200 after", async () => {
    vi.mocked(repo.joinByCode).mockResolvedValueOnce({
      id: SQUAD_ID,
      name: "Purdue Iron",
      joined: true,
    });
    const first = await request(app)
      .post("/squads/join")
      .set("Authorization", auth)
      .send({ code: " abc-234 " });
    expect(first.status).toBe(201);
    expect(first.body).toEqual({ squad: { id: SQUAD_ID, name: "Purdue Iron" }, joined: true });
    expect(repo.joinByCode).toHaveBeenCalledWith(USER_ID, "ABC234");
    expect(ensureProfile).toHaveBeenCalledWith(USER_ID, expect.any(String));
    vi.mocked(repo.joinByCode).mockResolvedValueOnce({
      id: SQUAD_ID,
      name: "Purdue Iron",
      joined: false,
    });
    const again = await request(app)
      .post("/squads/join")
      .set("Authorization", auth)
      .send({ code: "ABC234" });
    expect(again.status).toBe(200);
    expect(again.body.joined).toBe(false);
  });

  it("answers 404 for a code nobody has and 400 for one that cannot be a code", async () => {
    vi.mocked(repo.joinByCode).mockResolvedValueOnce(null);
    const missing = await request(app)
      .post("/squads/join")
      .set("Authorization", auth)
      .send({ code: "ZZZZZZ" });
    expect(missing.status).toBe(404);
    for (const body of [
      { code: "ABC23" },
      { code: "ABC2345" },
      { code: "AB*234" },
      {},
      { code: 5 },
    ]) {
      const res = await request(app).post("/squads/join").set("Authorization", auth).send(body);
      expect(res.status).toBe(400);
    }
    expect(repo.joinByCode).toHaveBeenCalledTimes(1);
  });

  it("slows down code guessing: 429 after twenty misses, cleared by a hit", async () => {
    vi.mocked(repo.joinByCode).mockResolvedValue(null);
    for (let i = 0; i < 20; i++) {
      const res = await request(app)
        .post("/squads/join")
        .set("Authorization", auth)
        .send({ code: "ZZZZZZ" });
      expect(res.status).toBe(404);
    }
    const blocked = await request(app)
      .post("/squads/join")
      .set("Authorization", auth)
      .send({ code: "ABC234" });
    expect(blocked.status).toBe(429);
    expect(repo.joinByCode).toHaveBeenCalledTimes(20);
    resetAttempts();
    vi.mocked(repo.joinByCode).mockResolvedValueOnce({ id: SQUAD_ID, name: "x", joined: true });
    const hit = await request(app)
      .post("/squads/join")
      .set("Authorization", auth)
      .send({ code: "ABC234" });
    expect(hit.status).toBe(201);
  });

  it("does not let the code of a squad you are already in reset the count", async () => {
    resetAttempts();
    const join = (code: string) =>
      request(app).post("/squads/join").set("Authorization", auth).send({ code });
    vi.mocked(repo.joinByCode).mockResolvedValue(null);
    for (let i = 0; i < 19; i++) expect((await join("ZZZZZZ")).status).toBe(404);
    // the person's own squad: accepted, but it is not a new join
    vi.mocked(repo.joinByCode).mockResolvedValueOnce({ id: SQUAD_ID, name: "x", joined: false });
    expect((await join("ABC234")).status).toBe(200);
    expect((await join("ZZZZZZ")).status).toBe(404);
    expect((await join("ZZZZZZ")).status).toBe(429);
    resetAttempts();
  });

  it("lists the caller's squads", async () => {
    vi.mocked(repo.listSquads).mockResolvedValue([
      { id: SQUAD_ID, name: "Purdue Iron", member_count: 2, is_owner: true, joined_at: new Date() },
    ]);
    const res = await request(app).get("/squads").set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(repo.listSquads).toHaveBeenCalledWith(USER_ID);
    expect(res.body.squads[0]).toMatchObject({
      name: "Purdue Iron",
      member_count: 2,
      is_owner: true,
    });
  });

  it("returns the roster as the repo shapes it, and 404 when the caller is not a member", async () => {
    vi.mocked(repo.squadDetail).mockResolvedValueOnce({
      squad: {
        id: SQUAD_ID,
        name: "Purdue Iron",
        join_code: "ABC234",
        created_at: created.created_at,
        is_owner: true,
        member_count: 2,
      },
      members: [
        {
          user_id: USER_ID,
          display_name: "Ana",
          joined_at: created.created_at,
          is_me: true,
          is_owner: true,
          last_workout_at: new Date("2026-11-03T10:00:00Z"),
          workouts_7d: 3,
          records_7d: 1,
        },
        {
          user_id: OTHER_ID,
          display_name: "Ben",
          joined_at: created.created_at,
          is_me: false,
          is_owner: false,
          last_workout_at: null,
          workouts_7d: 0,
          records_7d: 0,
        },
      ],
    });
    const res = await request(app).get(`/squads/${SQUAD_ID}`).set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(repo.squadDetail).toHaveBeenCalledWith(USER_ID, SQUAD_ID);
    expect(res.body.squad.join_code).toBe("ABC234");
    expect(res.body.members).toHaveLength(2);
    expect(res.body.members[1]).toEqual({
      user_id: OTHER_ID,
      display_name: "Ben",
      joined_at: created.created_at.toISOString(),
      is_me: false,
      is_owner: false,
      last_workout_at: null,
      workouts_7d: 0,
      records_7d: 0,
    });
    vi.mocked(repo.squadDetail).mockResolvedValueOnce(null);
    const gone = await request(app).get(`/squads/${SQUAD_ID}`).set("Authorization", auth);
    expect(gone.status).toBe(404);
    const bad = await request(app).get("/squads/not-a-uuid").set("Authorization", auth);
    expect(bad.status).toBe(400);
  });

  it("ranks the leaderboard from the repo's counts and marks the caller", async () => {
    const THIRD_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    const lastSession = new Date("2026-12-08T23:10:00Z");
    // roster order, which is not the ranking
    vi.mocked(repo.leaderboardRows).mockResolvedValueOnce([
      {
        user_id: USER_ID,
        display_name: "Ana",
        joined_at: created.created_at,
        is_me: true,
        sessions: 3,
        records: 2,
        last_session_at: new Date("2026-12-07T10:00:00Z"),
      },
      {
        user_id: OTHER_ID,
        display_name: "Ben",
        joined_at: created.created_at,
        is_me: false,
        sessions: 0,
        records: 0,
        last_session_at: null,
      },
      {
        user_id: THIRD_ID,
        display_name: "Cy",
        joined_at: created.created_at,
        is_me: false,
        sessions: 9,
        records: 1,
        last_session_at: lastSession,
      },
    ]);
    const res = await request(app)
      .get(`/squads/${SQUAD_ID}/leaderboard`)
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(repo.leaderboardRows).toHaveBeenCalledWith(USER_ID, SQUAD_ID);
    expect(res.body.window_days).toBe(28);
    expect(res.body.entries).toEqual([
      {
        rank: 1,
        user_id: THIRD_ID,
        display_name: "Cy",
        is_me: false,
        sessions: 9,
        records: 1,
        last_session_at: lastSession.toISOString(),
      },
      {
        rank: 2,
        user_id: USER_ID,
        display_name: "Ana",
        is_me: true,
        sessions: 3,
        records: 2,
        last_session_at: "2026-12-07T10:00:00.000Z",
      },
      {
        rank: 3,
        user_id: OTHER_ID,
        display_name: "Ben",
        is_me: false,
        sessions: 0,
        records: 0,
        last_session_at: null,
      },
    ]);
    // counts and times only: nothing about a weight ever leaves this route
    expect(JSON.stringify(res.body)).not.toMatch(/weight|reps|e1rm|kg|joined_at/);
  });

  it("answers 404 to someone outside the squad and 400 to a malformed id", async () => {
    vi.mocked(repo.leaderboardRows).mockResolvedValueOnce(null);
    const gone = await request(app)
      .get(`/squads/${SQUAD_ID}/leaderboard`)
      .set("Authorization", auth);
    expect(gone.status).toBe(404);
    expect(gone.body).toEqual({ error: "no squad with that id" });
    expect(repo.leaderboardRows).toHaveBeenCalledTimes(1);
    const bad = await request(app).get("/squads/not-a-uuid/leaderboard").set("Authorization", auth);
    expect(bad.status).toBe(400);
    expect(bad.body).toEqual({ error: "bad squad id" });
    // the bad id never reached the database
    expect(repo.leaderboardRows).toHaveBeenCalledTimes(1);
  });

  it("leaves a squad, and 404s when there was nothing to leave", async () => {
    vi.mocked(repo.leaveSquad).mockResolvedValueOnce(true);
    const ok = await request(app)
      .delete(`/squads/${SQUAD_ID}/members/me`)
      .set("Authorization", auth);
    expect(ok.status).toBe(204);
    expect(repo.leaveSquad).toHaveBeenCalledWith(USER_ID, SQUAD_ID);
    vi.mocked(repo.leaveSquad).mockResolvedValueOnce(false);
    const gone = await request(app)
      .delete(`/squads/${SQUAD_ID}/members/me`)
      .set("Authorization", auth);
    expect(gone.status).toBe(404);
    const bad = await request(app).delete("/squads/nope/members/me").set("Authorization", auth);
    expect(bad.status).toBe(400);
  });
});
