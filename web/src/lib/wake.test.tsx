import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WakeNotice from "./WakeNotice";
import { apiGet, apiPost } from "./api";
import { GIVE_UP_MS, QUIET_MS, SLOW_MS, WAITS_MS, fetchAwake } from "./wake";

const NOTICE = "Waking the server. This can take a minute.";
const notice = () => screen.queryByText(NOTICE);

// What the host sends while the API is still asleep: a web page, not JSON.
const asleep = (status = 503) =>
  new Response("<html>starting</html>", { status, headers: { "Content-Type": "text/html" } });

function stubFetch(...answers: Array<Response | Error>) {
  const fetchMock = vi.fn(async (_input: string, _init?: RequestInit) => {
    const next = answers.length > 1 ? answers.shift()! : answers[0];
    if (next instanceof Error) throw next;
    return next.clone();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("fetchAwake", () => {
  it("hands back an answer from the API without waiting", async () => {
    const fetchMock = stubFetch(Response.json({ ok: true }));
    render(<WakeNotice />);
    const res = await fetchAwake("/api/health");
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(notice()).toBeNull();
  });

  it("asks a read again while the host is waking and says so", async () => {
    const fetchMock = stubFetch(asleep(503), asleep(502), Response.json({ ok: true }));
    render(<WakeNotice />);
    const call = fetchAwake("/api/health");
    await pass(0);
    expect(notice()).toBeInTheDocument();
    await pass(WAITS_MS[0] + WAITS_MS[1]);
    const res = await call;
    expect(res.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    await pass(0);
    expect(notice()).toBeNull();
  });

  it("waits between tries, for about as long as the host takes to wake", async () => {
    const fetchMock = stubFetch(asleep());
    void fetchAwake("/api/health");
    await pass(WAITS_MS[0] - 1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const total = WAITS_MS.reduce((sum, ms) => sum + ms, 0);
    expect(total).toBeGreaterThanOrEqual(90_000);
    expect(total).toBeLessThan(GIVE_UP_MS);
    await pass(total);
  });

  it("reads a gateway error in any format as the host, not the API", async () => {
    const plain = new Response("", { status: 502, headers: { "Content-Type": "text/plain" } });
    const bare = new Response(null, { status: 504 });
    const fetchMock = stubFetch(plain, bare, Response.json({ ok: true }));
    const call = fetchAwake("/api/health");
    await pass(WAITS_MS[0] + WAITS_MS[1]);
    expect((await call).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("treats a web page with status 200 as not the API", async () => {
    const page = new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
    const fetchMock = stubFetch(page, Response.json({ exercises: [] }));
    const call = fetchAwake("/api/exercises");
    await pass(WAITS_MS[0]);
    expect((await call).headers.get("content-type")).toContain("application/json");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not ask again when the API itself reports a failure", async () => {
    for (const status of [500, 503]) {
      const fetchMock = stubFetch(Response.json({ error: "unavailable" }, { status }));
      const res = await fetchAwake("/api/me");
      expect(res.status).toBe(status);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("leaves other answers alone unless the status says the host is down", async () => {
    const answers = [
      new Response(JSON.stringify({ ok: true })),
      new Response("not found", { status: 404 }),
      new Response("<pre>Cannot GET /nope</pre>", {
        status: 404,
        headers: { "Content-Type": "text/html" },
      }),
    ];
    for (const answer of answers) {
      const fetchMock = stubFetch(answer);
      expect((await fetchAwake("/api/nope")).status).toBe(answer.status);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  });

  it("never sends a write twice", async () => {
    const fetchMock = stubFetch(asleep(503));
    const res = await fetchAwake("/api/workouts", { method: "POST" });
    expect(res.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("wakes the host with a read before a write that follows a long quiet spell", async () => {
    const fetchMock = stubFetch(Response.json({ ok: true }));
    await fetchAwake("/api/me");
    await fetchAwake("/api/sets", { method: "POST" }, "/api/health");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await pass(QUIET_MS + 1);
    fetchMock.mockClear();
    stubFetch(asleep(), Response.json({ ok: true }));
    const call = fetchAwake("/api/sets", { method: "POST" }, "/api/health");
    await pass(WAITS_MS[0]);
    expect((await call).status).toBe(200);
    const calls = vi.mocked(fetch).mock.calls.map(([url, init]) => [url, init?.method ?? "GET"]);
    expect(calls).toEqual([
      ["/api/health", "GET"],
      ["/api/health", "GET"],
      ["/api/sets", "POST"],
    ]);
  });

  it("gives up after the last wait and returns what the host said", async () => {
    const fetchMock = stubFetch(asleep(503));
    render(<WakeNotice />);
    const call = fetchAwake("/api/health");
    await pass(WAITS_MS.reduce((sum, ms) => sum + ms, 0));
    const res = await call;
    expect(res.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(WAITS_MS.length + 1);
    await pass(0);
    expect(notice()).toBeNull();
  });

  it("stops asking once the tries themselves have used up the time", async () => {
    const held = 60_000;
    const fetchMock = vi.fn(
      () => new Promise<Response>((resolve) => setTimeout(() => resolve(asleep(504)), held)),
    );
    vi.stubGlobal("fetch", fetchMock);
    const call = fetchAwake("/api/health");
    await pass(held + WAITS_MS[0] + held);
    expect((await call).status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not wait in development, where a 502 means the local API is not running", async () => {
    vi.stubEnv("MODE", "development");
    const fetchMock = stubFetch(new Response("", { status: 502 }));
    expect((await fetchAwake("/api/health")).status).toBe(502);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("shows the notice for any call that has been pending a while", async () => {
    let answer!: (res: Response) => void;
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => (answer = resolve))),
    );
    render(<WakeNotice />);
    const call = fetchAwake("/api/workouts", { method: "POST" });
    await pass(SLOW_MS - 1);
    expect(notice()).toBeNull();
    await pass(1);
    expect(notice()).toBeInTheDocument();
    answer(Response.json({ id: "w1" }));
    await call;
    await pass(0);
    expect(notice()).toBeNull();
  });

  it("keeps the notice until the last of several calls is done", async () => {
    const answers: Array<(res: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))),
    );
    render(<WakeNotice />);
    const first = fetchAwake("/api/me");
    const second = fetchAwake("/api/workouts/current");
    await pass(SLOW_MS);
    answers[0](Response.json({}));
    await first;
    await pass(0);
    expect(notice()).toBeInTheDocument();
    answers[1](Response.json({}));
    await second;
    await pass(0);
    expect(notice()).toBeNull();
  });

  it("lets a network failure through at once", async () => {
    const fetchMock = stubFetch(new TypeError("Failed to fetch"));
    render(<WakeNotice />);
    await expect(fetchAwake("/api/health")).rejects.toThrow("Failed to fetch");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(notice()).toBeNull();
  });

  it("takes the notice down when a call it was shown for then fails", async () => {
    stubFetch(asleep(), new TypeError("Failed to fetch"));
    render(<WakeNotice />);
    const call = fetchAwake("/api/health");
    const failed = expect(call).rejects.toThrow("Failed to fetch");
    await pass(0);
    expect(notice()).toBeInTheDocument();
    await pass(WAITS_MS[0]);
    await failed;
    await pass(0);
    expect(notice()).toBeNull();
  });
});

describe("the API client", () => {
  it("asks a read again while the host is waking", async () => {
    const fetchMock = stubFetch(asleep(), Response.json({ ok: true }));
    const call = apiGet<{ ok: boolean }>("/health");
    await pass(WAITS_MS[0]);
    expect(await call).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends a write once and reports what came back", async () => {
    const fetchMock = stubFetch(asleep());
    await expect(apiPost("/workouts")).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
