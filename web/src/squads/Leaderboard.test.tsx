import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";
import { mockApi } from "../test/mockApi";
import Leaderboard, { type LeaderboardData, type LeaderboardEntry } from "./Leaderboard";
import type { SquadDetail } from "./types";

const SQUAD_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_SQUAD = "22222222-2222-4222-8222-222222222222";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const CY = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const DEE = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ROUTE = `GET /squads/${SQUAD_ID}/leaderboard`;

const entry = (over: Partial<LeaderboardEntry>): LeaderboardEntry => ({
  rank: 1,
  user_id: BEN,
  display_name: "Ben",
  is_me: false,
  sessions: 0,
  records: 0,
  last_session_at: null,
  ...over,
});

// ranked by the API, so not in name order: the page must keep it as sent
const board: LeaderboardData = {
  window_days: 28,
  entries: [
    entry({
      rank: 1,
      user_id: CY,
      display_name: "Cy",
      sessions: 9,
      records: 4,
      last_session_at: "2026-12-08T23:10:00.000Z",
    }),
    entry({
      rank: 2,
      user_id: ME,
      display_name: "Ana",
      is_me: true,
      sessions: 9,
      records: 2,
      last_session_at: "2026-12-09T01:02:00.000Z",
    }),
    entry({ rank: 3 }),
  ],
};

const rowsOf = (table: HTMLElement) => within(table).getAllByRole("row").slice(1);
const cells = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((td) => td.textContent);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Leaderboard", () => {
  it("lists members in the order the API ranked them", async () => {
    const api = mockApi({ [ROUTE]: () => board });
    render(<Leaderboard squadId={SQUAD_ID} />);
    const table = await screen.findByRole("table", { name: "Leaderboard" });
    expect(api.calls).toEqual([ROUTE]);
    expect(screen.getByRole("heading", { name: "Leaderboard" })).toBeInTheDocument();
    expect(screen.getByText("Last 4 weeks")).toBeInTheDocument();
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["#", "Member", "Sessions", "PRs"]);
    expect(within(table).getByRole("columnheader", { name: "Rank" })).toHaveTextContent("#");
    const rows = rowsOf(table);
    expect(
      rows.map((row) => within(row).getByRole("rowheader").textContent?.replace(/you$/, "")),
    ).toEqual(["Cy", "Ana", "Ben"]);
    // rank, sessions, PRs
    expect(rows.map(cells)).toEqual([
      ["1", "9", "4"],
      ["2", "9", "2"],
      ["3", "0", "0"],
    ]);
    // the heads are short, so one line says what they count and what never counts
    expect(screen.getByText("Finished workouts, then PRs. Never by weight.")).toBeInTheDocument();
    // the squad page already has a status line of its own
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("marks the current member", async () => {
    mockApi({ [ROUTE]: () => board });
    render(<Leaderboard squadId={SQUAD_ID} />);
    const table = await screen.findByRole("table", { name: "Leaderboard" });
    const [cy, ana, ben] = rowsOf(table);
    expect(ana).toHaveAttribute("aria-current", "true");
    expect(within(ana).getByText("you")).toBeInTheDocument();
    expect(ana.className).toContain("bg-paper-2");
    for (const other of [cy, ben]) {
      expect(other).not.toHaveAttribute("aria-current");
      expect(within(other).queryByText("you")).toBeNull();
      expect(other.className).not.toContain("bg-paper-2");
    }
  });

  it("mutes a member with no session in the window, whatever their PRs", async () => {
    mockApi({
      [ROUTE]: () => ({
        window_days: 28,
        entries: [
          entry({ rank: 1, user_id: CY, display_name: "Cy", sessions: 9, records: 4 }),
          // finished a workout and beat nothing: still showed up
          entry({ rank: 2, user_id: ME, display_name: "Ana", is_me: true, sessions: 1 }),
          // a PR in a workout that is still open: a record, but no session yet
          entry({ rank: 3, user_id: DEE, display_name: "Dee", records: 1 }),
          entry({ rank: 4 }),
        ],
      }),
    });
    render(<Leaderboard squadId={SQUAD_ID} />);
    const table = await screen.findByRole("table", { name: "Leaderboard" });
    const [cy, ana, dee, ben] = rowsOf(table);
    const rankCell = (row: HTMLElement) => within(row).getAllByRole("cell")[0];
    for (const idle of [dee, ben]) {
      expect(idle.className).toContain("text-muted");
      expect(rankCell(idle).className).not.toContain("text-ink-2");
    }
    for (const showedUp of [cy, ana]) {
      expect(showedUp.className).not.toContain("text-muted");
      expect(rankCell(showedUp).className).toContain("text-ink-2");
    }
  });

  it("never shows a weight", async () => {
    mockApi({
      // even if the API ever sent one, there is no column to put it in
      [ROUTE]: () => ({
        ...board,
        entries: board.entries.map((e) => ({ ...e, weight_kg: 142.5, best: "315 lb" })),
      }),
    });
    render(<Leaderboard squadId={SQUAD_ID} />);
    await screen.findByRole("table", { name: "Leaderboard" });
    const section = screen.getByRole("region", { name: "Leaderboard" });
    expect(section.textContent).not.toMatch(/\b(lb|kg)\b/i);
    expect(section.textContent).not.toMatch(/142|315/);
  });

  it("shows nothing when the API answers 404", async () => {
    // no handler: mockApi answers 404, as an API one deploy behind would
    const api = mockApi({});
    render(<Leaderboard squadId={SQUAD_ID} />);
    await waitFor(() => expect(api.calls).toEqual([ROUTE]));
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Leaderboard" })).toBeNull());
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("offers a retry when it cannot load", async () => {
    let fail = true;
    const api = mockApi({
      [ROUTE]: () => {
        if (fail) throw new Error("down");
        return board;
      },
    });
    render(<Leaderboard squadId={SQUAD_ID} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the leaderboard.");
    expect(screen.queryByRole("table")).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("table", { name: "Leaderboard" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.calls).toEqual([ROUTE, ROUTE]);
  });

  it("says it is loading until the board arrives, and again on a retry", async () => {
    const answers: Array<(res: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))),
    );
    render(<Leaderboard squadId={SQUAD_ID} />);
    const section = screen.getByRole("region", { name: "Leaderboard" });
    expect(within(section).getByText("Loading…")).toBeInTheDocument();
    await waitFor(() => expect(answers).toHaveLength(1));
    answers[0](new Response("boom", { status: 500 }));
    expect(await within(section).findByRole("alert")).toBeInTheDocument();
    expect(within(section).queryByText("Loading…")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    // the old error goes at once, not when the second answer lands
    expect(within(section).getByText("Loading…")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1](Response.json(board));
    expect(await within(section).findByRole("table", { name: "Leaderboard" })).toBeInTheDocument();
    expect(within(section).queryByText("Loading…")).toBeNull();
  });

  it("loads the other board when the squad changes", async () => {
    mockApi({
      [ROUTE]: () => board,
      [`GET /squads/${OTHER_SQUAD}/leaderboard`]: () => ({
        window_days: 28,
        entries: [entry({ user_id: ME, display_name: "Ana", is_me: true, sessions: 1 })],
      }),
    });
    const view = render(<Leaderboard squadId={SQUAD_ID} />);
    expect(rowsOf(await screen.findByRole("table", { name: "Leaderboard" }))).toHaveLength(3);
    view.rerender(<Leaderboard squadId={OTHER_SQUAD} />);
    await waitFor(() =>
      expect(rowsOf(screen.getByRole("table", { name: "Leaderboard" }))).toHaveLength(1),
    );
    expect(screen.queryByText("Cy")).toBeNull();
  });

  it("ignores a late answer to a request it has moved on from", async () => {
    const answers: Array<(res: Response) => void> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise<Response>((resolve) => answers.push(resolve))),
    );
    // one turn of the event loop: time for an answer that has been read to reach the page
    const turn = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    const shown = () => rowsOf(screen.getByRole("table", { name: "Leaderboard" }));

    // there, away, and back again before anything has answered
    const view = render(<Leaderboard squadId={SQUAD_ID} />);
    await waitFor(() => expect(answers).toHaveLength(1));
    view.rerender(<Leaderboard squadId={OTHER_SQUAD} />);
    await waitFor(() => expect(answers).toHaveLength(2));
    view.rerender(<Leaderboard squadId={SQUAD_ID} />);
    await waitFor(() => expect(answers).toHaveLength(3));
    answers[2](Response.json(board));
    await waitFor(() => expect(shown()).toHaveLength(3));

    // the other squad's board straggles in
    const late = Response.json({
      window_days: 28,
      entries: [entry({ user_id: ME, display_name: "Ana", is_me: true, sessions: 1 })],
    });
    const read = vi.spyOn(late, "json");
    answers[1](late);
    await waitFor(() => expect(read).toHaveBeenCalled());
    await read.mock.results[0].value;
    await turn();
    expect(shown()).toHaveLength(3);

    // and the very first request fails long after it stopped mattering
    answers[0](new Response("boom", { status: 500 }));
    await turn();
    expect(shown()).toHaveLength(3);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("Leaderboard on the squad page", () => {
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

  function renderPage() {
    state.session = fakeSession();
    return render(
      <MemoryRouter initialEntries={[`/squads/${SQUAD_ID}`]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
  }

  it("sits above the roster, below the join code", async () => {
    const api = mockApi({ [`GET /squads/${SQUAD_ID}`]: () => detail, [ROUTE]: () => board });
    renderPage();
    const table = await screen.findByRole("table", { name: "Leaderboard" });
    expect(api.calls).toContain(ROUTE);
    expect(screen.getAllByRole("table").map((t) => t.getAttribute("aria-label"))).toEqual([
      "Leaderboard",
      "Members",
    ]);
    const code = screen.getByRole("heading", { name: "Join code" });
    expect(code.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // the roster keeps its own caption for its own 7 days
    expect(screen.getByText("Workouts and PRs, last 7 days")).toBeInTheDocument();
  });

  it("leaves the rest of the page alone when the board cannot load", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => detail,
      [ROUTE]: () => {
        throw new Error("down");
      },
    });
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the leaderboard.");
    expect(screen.getByRole("table", { name: "Members" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Leave squad" })).toBeInTheDocument();
  });
});
