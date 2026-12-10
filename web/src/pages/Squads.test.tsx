import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";
import { mockApi } from "../test/mockApi";
import type { SquadDetail, SquadMember } from "../squads/types";
import { initial, relativeDay, shortDate } from "../squads/types";

const SQUAD_ID = "11111111-1111-4111-8111-111111111111";
const ME = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BEN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const member = (over: Partial<SquadMember>): SquadMember => ({
  user_id: BEN,
  display_name: "Ben",
  joined_at: "2026-11-01T10:00:00Z",
  is_me: false,
  is_owner: false,
  last_workout_at: null,
  workouts_7d: 0,
  records_7d: 0,
  ...over,
});

// built from local calendar fields so the roster test survives DST and midnight
const twoDaysAgo = (() => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2, 12).toISOString();
})();

const detail: SquadDetail = {
  squad: {
    id: SQUAD_ID,
    name: "Purdue Iron",
    join_code: "ABC234",
    created_at: "2026-11-01T10:00:00Z",
    is_owner: true,
    member_count: 2,
  },
  members: [
    member({
      user_id: ME,
      display_name: "Ana",
      is_me: true,
      is_owner: true,
      last_workout_at: twoDaysAgo,
      workouts_7d: 3,
      records_7d: 1,
    }),
    member({}),
  ],
};

const summary = {
  id: SQUAD_ID,
  name: "Purdue Iron",
  member_count: 2,
  is_owner: true,
  joined_at: "2026-11-01T10:00:00Z",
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SquadsPage", () => {
  it("shows the empty state with both forms", async () => {
    mockApi({ "GET /squads": () => ({ squads: [] }) });
    renderAt("/squads");
    expect(await screen.findByText(/No squads yet/)).toBeInTheDocument();
    expect(screen.getByLabelText("Squad name")).toBeInTheDocument();
    expect(screen.getByLabelText("Join code")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Join" })).toBeDisabled();
  });

  it("lists squads with their size and the owner tag", async () => {
    mockApi({
      "GET /squads": () => ({
        squads: [
          summary,
          { ...summary, id: "2", name: "Lunch lifters", member_count: 1, is_owner: false },
        ],
      }),
    });
    renderAt("/squads");
    const list = await screen.findByRole("list", { name: "Your squads" });
    expect(within(list).getByText("Purdue Iron")).toBeInTheDocument();
    expect(within(list).getByText(/2 members/)).toBeInTheDocument();
    expect(within(list).getByText(/1 member$/)).toBeInTheDocument();
    expect(within(list).getAllByText("owner")).toHaveLength(1);
  });

  it("creates a squad once even when tapped twice, then shows its code", async () => {
    const posted: unknown[] = [];
    mockApi({
      "GET /squads": () => ({ squads: [] }),
      "POST /squads": (body) => {
        posted.push(body);
        return { squad: { id: SQUAD_ID, name: "Purdue Iron", join_code: "ABC234" } };
      },
      [`GET /squads/${SQUAD_ID}`]: () => detail,
    });
    renderAt("/squads");
    fireEvent.change(await screen.findByLabelText("Squad name"), {
      target: { value: " Purdue Iron " },
    });
    const create = screen.getByRole("button", { name: "Create" });
    fireEvent.click(create);
    fireEvent.click(create);
    expect(await screen.findByRole("heading", { name: "Purdue Iron" })).toBeInTheDocument();
    expect(posted).toEqual([{ name: "Purdue Iron" }]);
    expect(screen.getByText("ABC234")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy code" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/Squad created/);
  });

  it("joins with a code as typed on a phone and lands on the squad", async () => {
    const posted: unknown[] = [];
    mockApi({
      "GET /squads": () => ({ squads: [] }),
      "POST /squads/join": (body) => {
        posted.push(body);
        return { squad: { id: SQUAD_ID, name: "Purdue Iron" }, joined: true };
      },
      [`GET /squads/${SQUAD_ID}`]: () => detail,
    });
    renderAt("/squads");
    const input = (await screen.findByLabelText("Join code")) as HTMLInputElement;
    // typed on a full width keyboard, the code still lands as plain letters and digits
    fireEvent.change(input, { target: { value: "\uff21\uff22\uff23\uff12\uff13\uff14" } });
    expect(input.value).toBe("ABC234");
    fireEvent.change(input, { target: { value: "abc 234" } });
    expect(input.value).toBe("ABC234");
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByRole("heading", { name: "Purdue Iron" })).toBeInTheDocument();
    expect(posted).toEqual([{ code: "ABC234" }]);
    expect(screen.getByRole("status")).toHaveTextContent("You're in.");
  });

  it("explains a wrong code and a malformed one without leaving the page", async () => {
    let status = 404;
    mockApi({
      "GET /squads": () => ({ squads: [] }),
      "POST /squads/join": () => new Response("{}", { status }),
    });
    renderAt("/squads");
    const input = await screen.findByLabelText("Join code");
    fireEvent.change(input, { target: { value: "ZZZZZZ" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No squad has that code");
    status = 400;
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Codes are 6 letters and numbers."),
    );
    expect(screen.getByRole("heading", { name: "Squads" })).toBeInTheDocument();
  });

  it("offers a retry when the list cannot load", async () => {
    let fail = true;
    mockApi({
      "GET /squads": () => {
        if (fail) throw new Error("down");
        return { squads: [summary] };
      },
    });
    renderAt("/squads");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your squads.");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Purdue Iron")).toBeInTheDocument();
  });
});

describe("SquadPage", () => {
  it("shows the roster with tags, counts, and when each member last trained", async () => {
    mockApi({ [`GET /squads/${SQUAD_ID}`]: () => detail });
    renderAt(`/squads/${SQUAD_ID}`);
    const table = await screen.findByRole("table", { name: "Members" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent),
    ).toEqual(["Member", "7 days", "PRs", "Last"]);
    // the heads are short to leave the names room, so one line says what they count
    expect(screen.getByText("Workouts and PRs, last 7 days")).toBeInTheDocument();
    // the first row is the column heads
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    const cells = (row: HTMLElement) =>
      within(row)
        .getAllByRole("cell")
        .map((td) => td.textContent);
    expect(within(rows[0]).getByText("Ana")).toBeInTheDocument();
    expect(within(rows[0]).getByText("You · Owner")).toBeInTheDocument();
    expect(cells(rows[0])).toEqual(["3", "1", "2 days ago"]);
    expect(within(rows[1]).getByText("Ben")).toBeInTheDocument();
    expect(
      within(rows[1]).getByText(`Joined ${shortDate("2026-11-01T10:00:00Z")}`),
    ).toBeInTheDocument();
    expect(cells(rows[1])).toEqual(["0", "0", "Never"]);
    expect(screen.queryByText(/Just you so far/)).toBeNull();
  });

  it("labels a plain member as You and the other person as Owner", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => ({
        squad: { ...detail.squad, is_owner: false },
        members: [
          member({ display_name: "Ben", is_owner: true }),
          member({ user_id: ME, display_name: "Ana", is_me: true }),
        ],
      }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    const table = await screen.findByRole("table", { name: "Members" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(within(rows[0]).getByText("Owner")).toBeInTheDocument();
    expect(within(rows[1]).getByText("You")).toBeInTheDocument();
    expect(within(table).queryByText("You · Owner")).toBeNull();
    // the eyebrow only claims ownership for the owner
    expect(screen.queryByText(/you own it/)).toBeNull();
  });

  it("shows a record earned in a workout that is still open", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => ({
        ...detail,
        members: [detail.members[0], member({ workouts_7d: 0, records_7d: 1 })],
      }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    const table = await screen.findByRole("table", { name: "Members" });
    const ben = within(table).getByRole("row", { name: /Ben/ });
    const [workouts, records] = within(ben).getAllByRole("cell");
    expect(workouts).toHaveTextContent(/^0$/);
    expect(records).toHaveTextContent(/^1$/);
  });

  it("keeps the readable code out of the selectable text", async () => {
    mockApi({ [`GET /squads/${SQUAD_ID}`]: () => detail });
    renderAt(`/squads/${SQUAD_ID}`);
    const visible = await screen.findByText("ABC234");
    expect(visible.className).toContain("select-all");
    expect(visible.textContent).toBe("ABC234");
    expect(screen.getByText("A B C 2 3 4").className).toContain("sr-only");
  });

  it("copies the code and says so", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    mockApi({ [`GET /squads/${SQUAD_ID}`]: () => detail });
    renderAt(`/squads/${SQUAD_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Copy code" }));
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("ABC234");
  });

  it("leaves only on the second tap and returns to the list with a notice", async () => {
    const api = mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => detail,
      [`DELETE /squads/${SQUAD_ID}/members/me`]: () => undefined,
      "GET /squads": () => ({ squads: [] }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    const leave = await screen.findByRole("button", { name: "Leave squad" });
    fireEvent.click(leave);
    expect(screen.getByRole("button", { name: "Tap again to leave" })).toBeInTheDocument();
    expect(api.calls.filter((c) => c.startsWith("DELETE"))).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Tap again to leave" }));
    expect(await screen.findByRole("heading", { name: "Squads" })).toBeInTheDocument();
    expect(api.calls).toContain(`DELETE /squads/${SQUAD_ID}/members/me`);
    // the status line reads "Loading…" until the list arrives, then carries the notice
    expect(await screen.findByText(/You left Purdue Iron\./)).toBeInTheDocument();
  });

  it("treats leaving a squad you are already out of as done", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => detail,
      [`DELETE /squads/${SQUAD_ID}/members/me`]: () => new Response(null, { status: 404 }),
      "GET /squads": () => ({ squads: [] }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    fireEvent.click(await screen.findByRole("button", { name: "Leave squad" }));
    fireEvent.click(screen.getByRole("button", { name: "Tap again to leave" }));
    expect(await screen.findByRole("heading", { name: "Squads" })).toBeInTheDocument();
    expect(await screen.findByText(/You left Purdue Iron\./)).toBeInTheDocument();
  });

  it("warns that leaving alone deletes the squad", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => ({
        squad: { ...detail.squad, member_count: 1 },
        members: [detail.members[0]],
      }),
    });
    renderAt(`/squads/${SQUAD_ID}`);
    expect(await screen.findByText(/Just you so far/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Leave squad" }));
    expect(
      screen.getByRole("button", { name: "Tap again to leave and delete the squad" }),
    ).toBeInTheDocument();
  });

  it("tells a non member they are not in the squad, also for a malformed id", async () => {
    mockApi({ [`GET /squads/${SQUAD_ID}`]: () => new Response("{}", { status: 404 }) });
    renderAt(`/squads/${SQUAD_ID}`);
    expect(await screen.findByRole("alert")).toHaveTextContent("You are not in this squad.");
    expect(screen.getByRole("link", { name: "Back to your squads" })).toBeInTheDocument();
    mockApi({ "GET /squads/nope": () => new Response("{}", { status: 400 }) });
    renderAt("/squads/nope");
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
  });

  it("shows a notice once: it is gone from history after the first render", async () => {
    mockApi({ "GET /squads": () => ({ squads: [] }) });
    state.session = fakeSession();
    render(
      <MemoryRouter initialEntries={[{ pathname: "/squads", state: { notice: "You left X." } }]}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText(/You left X\./)).toBeInTheDocument();
    expect(window.history.state?.usr ?? null).toBeNull();
  });

  it("shows a retry when the squad cannot load", async () => {
    mockApi({
      [`GET /squads/${SQUAD_ID}`]: () => {
        throw new Error("down");
      },
    });
    renderAt(`/squads/${SQUAD_ID}`);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load this squad.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("roster helpers", () => {
  it("writes a join date as a short local month and day", () => {
    expect(shortDate(new Date(2026, 9, 12, 12, 0, 0).toISOString())).toBe("Oct 12");
    expect(shortDate(new Date(2026, 10, 1, 0, 30, 0).toISOString())).toBe("Nov 1");
  });

  it("takes the first character of a name for the square", () => {
    expect(initial("Ana")).toBe("A");
    expect(initial("  ben")).toBe("b");
    expect(initial("")).toBe("?");
  });
});

describe("relativeDay", () => {
  it("counts local calendar days", () => {
    const now = new Date(2026, 10, 5, 8, 0, 0);
    expect(relativeDay(new Date(2026, 10, 5, 1, 0, 0).toISOString(), now)).toBe("today");
    expect(relativeDay(new Date(2026, 10, 4, 23, 30, 0).toISOString(), now)).toBe("yesterday");
    expect(relativeDay(new Date(2026, 10, 1, 12, 0, 0).toISOString(), now)).toBe("4 days ago");
    expect(relativeDay(new Date(2026, 9, 10, 12, 0, 0).toISOString(), now)).toBe("3 weeks ago");
  });
});
