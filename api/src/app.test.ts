import { describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "./app.js";

describe("GET /health", () => {
  it("answers ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
  });
});

describe("caching", () => {
  it("tells proxies and browsers not to keep any answer", async () => {
    const health = await request(app).get("/health");
    expect(health.headers["cache-control"]).toBe("no-store");
    const missing = await request(app).get("/nope");
    expect(missing.headers["cache-control"]).toBe("no-store");
    const broken = await request(app)
      .post("/workouts")
      .set("Content-Type", "application/json")
      .send("{");
    expect(broken.headers["cache-control"]).toBe("no-store");
  });
});

describe("unknown routes", () => {
  it("return 404", async () => {
    const res = await request(app).get("/nope");
    expect(res.status).toBe(404);
  });
});
