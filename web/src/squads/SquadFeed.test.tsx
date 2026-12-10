import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";
import { mockApi } from "../test/mockApi";
import SquadFeed from "./SquadFeed";
import { POLL_MS, relativeTime, type SquadFeedResponse } from "./feed";
import type { SquadDetail } from "./types";

const SQUAD_ID = "11111111-1111-4111-8111-111111111111";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CARA = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const FEED = `GET /squads/${SQUAD_ID}/feed`;

// local noon, so nothing here sits near midnight in any time zone
const NOW = new Date(2026, 11, 10, 12, 0, 0);

// Ben shares his numbers and Cara does not; the viewer is Ana.
function feedAt(now: Date, over: Partial<SquadFeedResponse> = {}): SquadFeedResponse {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  return {
    version: "v1",
    unit: "lb",
    events: [
      {
        id: "record:dddddddd-0000-4000-8000-000000000012",
        type: "record",
        occurred_at: ago(20_000),
        user_id: BEN,
        display_name: "Ben",
        is_me: false,
        exercise_name: "Barbell Squat",
        kinds: ["max_e1rm", "max_weight"],
        weight_kg: 102.058,
        reps: 5,
      },
      {
        id: "record:dddddddd-0000-4000-8000-000000000031",
        type: "record",
        occurred_at: ago(4 * 60_000),
        user_id: CARA,
        display_name: "Cara",
        is_me: false,
        exercise_name: "Barbell Bench Press - Medium Grip",
        kinds: ["max_reps_at_weight"],
        weight_kg: null,
        reps: null,
      },
      {
        id: "workout:a2a2a2a2-0000-4000-8000-000000000002",
        type: "workout",
        occurred_at: ago(3 * 60 * 60_000),
        user_id: ME,
        display_name: "Ana",
        is_me: true,
        exercise_name: null,
        kinds: null,
        weight_kg: null,
        reps: null,
      },
    ],
    ...over,
  };
}

const feed = feedAt(NOW);
const [benRecord, caraRecord, anaWorkout] = feed.events;

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const rows = () =>
  within(screen.getByRole("list", { name: "Squad feed" })).getAllByRole("listitem");
// the addresses asked for, without the /api in front
const asked = (fetchMock: ReturnType<typeof mockApi>["fetchMock"]) =>
  fetchMock.mock.calls.map(([url]) => url.replace(/^\/api/, ""));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SquadFeed", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  it("lists records and finished workouts, newest first", async () => {
    mockApi({ [FEED]: () => feed });
    render(<SquadFeed squadId={SQUAD_ID} />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    await pass(0);
    expect(screen.getByRole("heading", { name: "Feed" })).toBeInTheDocument();
    expect(screen.getByText("Last 30 days")).toBeInTheDocument();
    const [ben, cara, ana] = rows();
    expect(rows()).toHaveLength(3);

    expect(ben).toHaveTextContent("Ben set a personal record on Barbell Squat");
    expect(within(ben).getByText("225 lb × 5")).toBeInTheDocument();
    expect(within(ben).getByText("just now")).toHaveAttribute("datetime", benRecord.occurred_at);
    expect(within(ben).getByTitle("best estimated one rep max, heaviest weight")).toHaveTextContent(
      "PR: best estimated one rep max, heaviest weight",
    );

    // Cara does not share numbers: the record shows, the weight does not
    expect(cara).toHaveTextContent(
      "Cara set a personal record on Barbell Bench Press - Medium Grip",
    );
    expect(cara).not.toHaveTextContent("×");
    expect(cara).not.toHaveTextContent(/\d (lb|kg)/);
    expect(within(cara).getByText("4 min ago")).toBeInTheDocument();
    expect(within(cara).getByTitle("most reps at this weight")).toBeInTheDocument();

    expect(ana).toHaveTextContent("You finished a workout");
    expect(ana).not.toHaveTextContent("Ana");
    expect(within(ana).getByText("3 hours ago")).toBeInTheDocument();
    expect(within(ana).queryByText(/PR/)).toBeNull();
  });

  it("shows a shared weight in the viewer's unit, as it was logged", async () => {
    mockApi({ [FEED]: () => ({ ...feed, unit: "kg" }) });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(within(rows()[0]).getByText("102.058 kg × 5")).toBeInTheDocument();
  });

  it("keeps the red mark for today's records", async () => {
    const earlier = new Date(2026, 11, 7, 12, 0, 0).toISOString();
    mockApi({
      [FEED]: () => ({
        ...feed,
        events: [benRecord, { ...caraRecord, occurred_at: earlier }],
      }),
    });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    const [today, past] = rows();
    expect(within(today).getByTitle(/heaviest weight/)).not.toHaveClass("is-past");
    expect(within(past).getByTitle("most reps at this weight")).toHaveClass("is-past");
    expect(within(past).getByText("3 days ago")).toBeInTheDocument();
  });

  it("says so when nothing has happened yet", async () => {
    mockApi({ [FEED]: () => ({ ...feed, events: [] }) });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(
      screen.getByText("Nothing yet. Records and finished workouts show up here."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("asks again every 12 seconds with the version it has, and a 204 changes nothing", async () => {
    let answers = 0;
    const api = mockApi({ [FEED]: () => (answers++ === 0 ? feed : undefined) });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(asked(api.fetchMock)).toEqual([`/squads/${SQUAD_ID}/feed`]);
    await pass(POLL_MS - 1);
    expect(api.fetchMock).toHaveBeenCalledTimes(1);
    await pass(1);
    expect(asked(api.fetchMock)[1]).toBe(`/squads/${SQUAD_ID}/feed?since=v1`);
    expect(rows()).toHaveLength(3);
    expect(within(rows()[0]).getByText("just now")).toBeInTheDocument();

    // the times move on with each answer, even when the list is the same
    await pass(POLL_MS * 4);
    expect(api.fetchMock).toHaveBeenCalledTimes(6);
    expect(within(rows()[0]).getByText("1 min ago")).toBeInTheDocument();
    expect(within(rows()[0]).getByText("225 lb × 5")).toBeInTheDocument();
  });

  it("replaces the whole list when the answer differs", async () => {
    const next: SquadFeedResponse = {
      ...feed,
      version: "v2",
      events: [
        {
          ...anaWorkout,
          id: "workout:b3b3b3b3-0000-4000-8000-000000000003",
          user_id: BEN,
          display_name: "Ben",
          is_me: false,
          occurred_at: NOW.toISOString(),
        },
        // Ben stopped sharing numbers, and Cara's set was deleted
        { ...benRecord, weight_kg: null, reps: null },
        anaWorkout,
      ],
    };
    let answers = 0;
    const api = mockApi({ [FEED]: () => (answers++ === 0 ? feed : next) });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(screen.getByText("225 lb × 5")).toBeInTheDocument();
    await pass(POLL_MS);
    const [first, second] = rows();
    expect(rows()).toHaveLength(3);
    expect(first).toHaveTextContent("Ben finished a workout");
    expect(second).toHaveTextContent("Ben set a personal record on Barbell Squat");
    expect(second).not.toHaveTextContent("×");
    expect(screen.queryByText("225 lb × 5")).toBeNull();
    expect(screen.queryByText(/Cara/)).toBeNull();
    // the next request carries the new version
    await pass(POLL_MS);
    expect(asked(api.fetchMock)[2]).toBe(`/squads/${SQUAD_ID}/feed?since=v2`);
  });

  it("does not ask while the tab is hidden, and asks once on the way back", async () => {
    const api = mockApi({ [FEED]: () => feed });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(api.fetchMock).toHaveBeenCalledTimes(1);

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(POLL_MS * 3);
    expect(api.fetchMock).toHaveBeenCalledTimes(1);

    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(0);
    expect(api.fetchMock).toHaveBeenCalledTimes(2);

    // two wake ups in a row while one request is out: still one request
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
    await pass(0);
    expect(api.fetchMock).toHaveBeenCalledTimes(3);
  });

  it("offers a retry when the first load fails", async () => {
    let fail = true;
    mockApi({
      [FEED]: () => {
        if (fail) throw new Error("down");
        return feed;
      },
    });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load the feed.");
    expect(screen.queryByRole("list")).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await pass(0);
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the list and says nothing when a later poll fails", async () => {
    let fail = false;
    const api = mockApi({
      [FEED]: () => {
        if (fail) throw new Error("down");
        return feed;
      },
    });
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    fail = true;
    await pass(POLL_MS);
    expect(api.fetchMock).toHaveBeenCalledTimes(2);
    expect(rows()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
    // and it keeps asking
    fail = false;
    await pass(POLL_MS);
    expect(api.fetchMock).toHaveBeenCalledTimes(3);
    expect(rows()).toHaveLength(3);
  });

  it("never has two requests out, not even when Retry is tapped during a poll", async () => {
    let answer!: (res: Response) => void;
    const fetchMock = vi
      .fn<(url: string, init?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal("fetch", fetchMock);
    render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    // the next poll goes out and hangs
    await pass(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    window.dispatchEvent(new Event("focus"));
    await pass(POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    answer(Response.json(feed));
    await pass(0);
    expect(rows()).toHaveLength(3);
  });

  it("shows nothing and stops asking when the API says 404 or 400", async () => {
    for (const status of [404, 400]) {
      const api = mockApi({ [FEED]: () => new Response("{}", { status }) });
      const { container, unmount } = render(<SquadFeed squadId={SQUAD_ID} />);
      await pass(0);
      expect(container).toBeEmptyDOMElement();
      expect(api.fetchMock).toHaveBeenCalledTimes(1);
      await pass(POLL_MS * 2);
      window.dispatchEvent(new Event("focus"));
      document.dispatchEvent(new Event("visibilitychange"));
      await pass(0);
      expect(api.fetchMock).toHaveBeenCalledTimes(1);
      unmount();
    }
  });

  it("stops asking once it is off the screen", async () => {
    const api = mockApi({ [FEED]: () => feed });
    const { unmount } = render(<SquadFeed squadId={SQUAD_ID} />);
    await pass(0);
    unmount();
    await pass(POLL_MS * 2);
    window.dispatchEvent(new Event("focus"));
    document.dispatchEvent(new Event("visibilitychange"));
    await pass(0);
    expect(api.fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("relativeTime", () => {
  const now = new Date(2026, 11, 10, 15, 0, 0);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  const MIN = 60_000;
  const HOUR = 60 * MIN;

  it("reads the last minute, and a clock a little ahead, as just now", () => {
    expect(relativeTime(ago(0), now)).toBe("just now");
    expect(relativeTime(ago(59_000), now)).toBe("just now");
    expect(relativeTime(ago(-5_000), now)).toBe("just now");
  });

  it("counts minutes, then hours", () => {
    expect(relativeTime(ago(MIN), now)).toBe("1 min ago");
    expect(relativeTime(ago(59 * MIN + 59_000), now)).toBe("59 min ago");
    expect(relativeTime(ago(HOUR), now)).toBe("1 hour ago");
    expect(relativeTime(ago(23 * HOUR + 59 * MIN), now)).toBe("23 hours ago");
  });

  it("falls back to calendar days from a day on", () => {
    expect(relativeTime(new Date(2026, 11, 9, 15, 0, 0).toISOString(), now)).toBe("yesterday");
    expect(relativeTime(new Date(2026, 11, 7, 12, 0, 0).toISOString(), now)).toBe("3 days ago");
    expect(relativeTime(new Date(2026, 10, 19, 12, 0, 0).toISOString(), now)).toBe("3 weeks ago");
  });
});

describe("the squad page", () => {
  const detail: SquadDetail = {
    squad: {
      id: SQUAD_ID,
      name: "Purdue Iron",
      join_code: "ABC234",
      created_at: "2026-11-01T10:00:00Z",
      is_owner: true,
      member_count: 1,
    },
    members: [
      {
        user_id: ME,
        display_name: "Ana",
        joined_at: "2026-11-01T10:00:00Z",
        is_me: true,
        is_owner: true,
        last_workout_at: null,
        workouts_7d: 0,
        records_7d: 0,
      },
    ],
  };

  function renderAt(path: string) {
    state.session = fakeSession();
    return render(
      <MemoryRouter initialEntries={[path]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
  }

  const follows = (a: Element, b: Element) =>
    Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it("shows the feed between the join code and the members", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => detail,
      [FEED]: () => feedAt(new Date()),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    const list = await screen.findByRole("list", { name: "Squad feed" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    const code = screen.getByRole("heading", { name: "Join code" });
    const members = screen.getByRole("table", { name: "Members" });
    expect(follows(code, list)).toBe(true);
    expect(follows(list, members)).toBe(true);
  });

  it("puts the feed above the leaderboard, and both above the members", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => detail,
      [FEED]: () => feedAt(new Date()),
      [`GET /squads/${SQUAD_ID}/leaderboard`]: () => ({
        window_days: 28,
        entries: [
          {
            rank: 1,
            user_id: ME,
            display_name: "Ana",
            is_me: true,
            sessions: 3,
            records: 2,
            last_session_at: "2026-11-30T10:00:00Z",
          },
        ],
      }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    const list = await screen.findByRole("list", { name: "Squad feed" });
    const board = await screen.findByRole("table", { name: "Leaderboard" });
    const members = screen.getByRole("table", { name: "Members" });
    expect(follows(list, board)).toBe(true);
    expect(follows(board, members)).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves the page as it was when the API has no feed route", async () => {
    const api = mockApi({ [`GET /squads/${SQUAD_ID}`]: () => detail });
    renderAt(`/squads/${SQUAD_ID}`);
    expect(await screen.findByRole("table", { name: "Members" })).toBeInTheDocument();
    await waitFor(() => expect(api.calls).toContain(FEED));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Feed" })).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
