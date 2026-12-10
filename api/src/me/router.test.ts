import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { SignJWT, exportJWK, generateKeyPair } from "jose";

vi.mock("./repo.js", () => ({
  ensureProfile: vi.fn(async (id: string, fallbackName: string) => ({
    id,
    display_name: fallbackName,
    weight_unit: "lb",
    share_numbers: false,
  })),
  updateWeightUnit: vi.fn(async (id: string, unit: "lb" | "kg") => ({
    id,
    display_name: "Ben",
    weight_unit: unit,
    share_numbers: false,
  })),
  saveTimezone: vi.fn(async () => true),
  sessionDays: vi.fn(),
}));

import { app } from "../app.js";
import { ensureProfile, saveTimezone, sessionDays, updateWeightUnit } from "./repo.js";

const secret = new TextEncoder().encode("test-secret-that-is-at-least-32-characters-long");
const USER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function token(claims: Record<string, unknown>) {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(USER_ID)
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(secret);
}

describe("GET /me", () => {
  beforeEach(() => {
    vi.mocked(ensureProfile).mockClear();
    vi.unstubAllGlobals();
  });

  it("needs a token", async () => {
    const res = await request(app).get("/me");
    expect(res.status).toBe(401);
    expect(ensureProfile).not.toHaveBeenCalled();
  });

  it("rejects a token it cannot verify", async () => {
    const res = await request(app).get("/me").set("Authorization", "Bearer not-a-token");
    expect(res.status).toBe(401);
  });

  it("answers 503, not 401, when the signing keys cannot be fetched", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("fetch failed");
      }),
    );
    const { privateKey } = await generateKeyPair("ES256");
    const t = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setSubject(USER_ID)
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(privateKey);
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await request(app).get("/me").set("Authorization", `Bearer ${t}`);
    spy.mockRestore();
    expect(res.status).toBe(503);
    expect(ensureProfile).not.toHaveBeenCalled();
  });

  it("creates the profile from the display name and returns it with the email", async () => {
    const t = await token({ email: "ben@example.com", user_metadata: { display_name: "Ben" } });
    const res = await request(app).get("/me").set("Authorization", `Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(ensureProfile).toHaveBeenCalledWith(USER_ID, "Ben");
    expect(res.body).toMatchObject({ id: USER_ID, display_name: "Ben", email: "ben@example.com" });
  });

  it("falls back to the email name when the display name is missing or blank", async () => {
    await request(app)
      .get("/me")
      .set("Authorization", `Bearer ${await token({ email: "jo.smith@example.com" })}`);
    expect(ensureProfile).toHaveBeenLastCalledWith(USER_ID, "jo.smith");
    await request(app)
      .get("/me")
      .set(
        "Authorization",
        `Bearer ${await token({ email: "jo.smith@example.com", user_metadata: { display_name: "   " } })}`,
      );
    expect(ensureProfile).toHaveBeenLastCalledWith(USER_ID, "jo.smith");
  });

  it("keeps a long name to forty characters without splitting an emoji", async () => {
    const name = "\u{1F4AA}".repeat(45);
    await request(app)
      .get("/me")
      .set("Authorization", `Bearer ${await token({ user_metadata: { display_name: name } })}`);
    expect(ensureProfile).toHaveBeenLastCalledWith(USER_ID, "\u{1F4AA}".repeat(40));
  });
  void exportJWK;
});

describe("PATCH /me", () => {
  beforeEach(() => {
    vi.mocked(ensureProfile).mockClear();
    vi.mocked(updateWeightUnit).mockClear();
  });

  it("requires authentication", async () => {
    const res = await request(app).patch("/me").send({ weight_unit: "kg" });
    expect(res.status).toBe(401);
    expect(updateWeightUnit).not.toHaveBeenCalled();
  });

  it("rejects invalid units and unexpected fields", async () => {
    const t = await token({ email: "ben@example.com" });
    for (const body of [{ weight_unit: "stone" }, { weight_unit: "kg", share_numbers: true }]) {
      const res = await request(app).patch("/me").set("Authorization", `Bearer ${t}`).send(body);
      expect(res.status).toBe(400);
    }
    expect(updateWeightUnit).not.toHaveBeenCalled();
  });

  it("rejects a request with no unit in it", async () => {
    const t = await token({ email: "ben@example.com" });
    for (const body of [undefined, {}, { weight_unit: null }, { weight_unit: "KG" }]) {
      const req = request(app).patch("/me").set("Authorization", `Bearer ${t}`);
      const res = await (body === undefined ? req : req.send(body));
      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "bad weight unit" });
    }
    expect(ensureProfile).not.toHaveBeenCalled();
    expect(updateWeightUnit).not.toHaveBeenCalled();
  });

  it("saves the unit only for the authenticated user", async () => {
    const t = await token({ email: "ben@example.com" });
    const res = await request(app)
      .patch("/me")
      .set("Authorization", `Bearer ${t}`)
      .send({ weight_unit: "kg" });
    expect(res.status).toBe(200);
    expect(ensureProfile).toHaveBeenCalledWith(USER_ID, "ben");
    expect(updateWeightUnit).toHaveBeenCalledWith(USER_ID, "kg");
    expect(res.body).toMatchObject({ id: USER_ID, weight_unit: "kg", email: "ben@example.com" });
  });
});

describe("GET /me/stats", () => {
  const INDY = "America/Indiana/Indianapolis";
  const lifted = {
    timezone: INDY,
    today: "2026-12-09",
    days: [
      { day: "2026-12-08", sessions: 2 },
      { day: "2026-12-06", sessions: 1 },
      { day: "2026-11-27", sessions: 1 },
    ],
  };
  let auth = "";

  beforeEach(async () => {
    vi.mocked(saveTimezone).mockClear().mockResolvedValue(true);
    vi.mocked(sessionDays).mockClear().mockResolvedValue(lifted);
    const t = await token({ email: "ben@example.com", user_metadata: { display_name: "Ben" } });
    auth = `Bearer ${t}`;
  });

  it("needs a token", async () => {
    const res = await request(app).get("/me/stats").query({ tz: INDY });
    expect(res.status).toBe(401);
    expect(saveTimezone).not.toHaveBeenCalled();
    expect(sessionDays).not.toHaveBeenCalled();
  });

  it("saves the browser's zone, then answers with this week and the streak", async () => {
    // A slow save: the days must not be read until the zone they are cut by is stored.
    let saved = false;
    let savedBeforeRead = false;
    vi.mocked(saveTimezone).mockImplementation(async () => {
      await new Promise((done) => setTimeout(done, 5));
      saved = true;
      return true;
    });
    vi.mocked(sessionDays).mockImplementation(async () => {
      savedBeforeRead = saved;
      return lifted;
    });
    const res = await request(app).get("/me/stats").query({ tz: INDY }).set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      timezone: INDY,
      week_start: "2026-12-07",
      week_end: "2026-12-13",
      sessions_this_week: 2,
      streak_weeks: 3,
    });
    expect(saveTimezone).toHaveBeenCalledTimes(1);
    expect(saveTimezone).toHaveBeenCalledWith(USER_ID, "Ben", INDY);
    expect(sessionDays).toHaveBeenCalledWith(USER_ID);
    expect(savedBeforeRead).toBe(true);
  });

  it("uses the zone already stored when the browser sends none", async () => {
    const res = await request(app).get("/me/stats").set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ timezone: INDY, sessions_this_week: 2, streak_weeks: 3 });
    expect(saveTimezone).not.toHaveBeenCalled();
  });

  it("answers zeros for a lifter with no sessions", async () => {
    vi.mocked(sessionDays).mockResolvedValue({
      timezone: "America/New_York",
      today: "2026-12-09",
      days: [],
    });
    const res = await request(app).get("/me/stats").set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      timezone: "America/New_York",
      week_start: "2026-12-07",
      week_end: "2026-12-13",
      sessions_this_week: 0,
      streak_weeks: 0,
    });
  });

  it("refuses a tz that is not shaped like a zone name", async () => {
    const bad = [
      "+05:30",
      "EST",
      "EST5EDT",
      "America/New York",
      "../etc/passwd",
      "America/Chicago;drop",
      "",
      // a name with nothing odd in it but its length
      `America/${"A".repeat(62)}`,
      // Postgres would read these three as fixed offsets, not as zones
      "Abc/Def+5",
      "Abc/Def5",
      "Abc/Def-5",
      // past the ends of the real Etc zones, the same trap
      "Etc/GMT+13",
      "Etc/GMT-15",
      "Etc/GMT+99",
    ];
    for (const tz of bad) {
      const res = await request(app).get("/me/stats").query({ tz }).set("Authorization", auth);
      expect(res.status, tz).toBe(400);
      expect(res.body).toEqual({ error: "bad time zone" });
    }
    const twice = await request(app)
      .get("/me/stats")
      .query("tz=America%2FChicago&tz=UTC")
      .set("Authorization", auth);
    expect(twice.status).toBe(400);
    // a plus sign that was not encoded arrives as a space
    const raw = await request(app).get("/me/stats?tz=Etc/GMT+5").set("Authorization", auth);
    expect(raw.status).toBe(400);
    expect(saveTimezone).not.toHaveBeenCalled();
    expect(sessionDays).not.toHaveBeenCalled();
  });

  it("passes a real zone name through unchanged, plus sign and hyphens included", async () => {
    const good = [
      "UTC",
      "Etc/GMT+5",
      "Etc/GMT-14",
      "America/Argentina/Buenos_Aires",
      "America/Port-au-Prince",
    ];
    for (const tz of good) {
      const res = await request(app).get("/me/stats").query({ tz }).set("Authorization", auth);
      expect(res.status, tz).toBe(200);
      expect(saveTimezone).toHaveBeenLastCalledWith(USER_ID, "Ben", tz);
    }
    expect(saveTimezone).toHaveBeenCalledTimes(good.length);
  });

  it("still answers when Postgres does not know the zone, with the zone it used", async () => {
    vi.mocked(saveTimezone).mockResolvedValue(false);
    const res = await request(app)
      .get("/me/stats")
      .query({ tz: "Mars/Olympus_Mons" })
      .set("Authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ timezone: INDY, week_start: "2026-12-07", streak_weeks: 3 });
    expect(saveTimezone).toHaveBeenCalledWith(USER_ID, "Ben", "Mars/Olympus_Mons");
  });
});
