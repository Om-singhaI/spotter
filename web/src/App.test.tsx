import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";
import { AuthProvider } from "./auth/AuthProvider";
import { fakeSession, state } from "./test/fakeSupabase";
import { mockApi } from "./test/mockApi";

const WORKOUT = {
  id: "11111111-1111-4111-8111-111111111111",
  started_at: "2026-11-11T18:10:00Z",
  finished_at: null,
};
const twoDaysAgo = (() => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2, 12).toISOString();
})();
const lifts = [
  { id: "Barbell_Squat", name: "Barbell Squat", sessions: 12, last_performed_at: twoDaysAgo },
  { id: "Barbell_Deadlift", name: "Barbell Deadlift", sessions: 1, last_performed_at: twoDaysAgo },
];
const squads = [
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "Purdue Iron",
    member_count: 3,
    is_owner: true,
    joined_at: "2026-11-01T10:00:00Z",
  },
];
const stats = {
  timezone: "America/Chicago",
  week_start: "2026-12-07",
  week_end: "2026-12-13",
  sessions_this_week: 2,
  streak_weeks: 7,
};
const base = {
  "GET /me": () => ({ display_name: "Om Singhal", weight_unit: "lb" }),
  "GET /me/stats": () => stats,
  "GET /workouts/current": () => ({ workout: null, sets: [] }),
  "GET /progress": () => ({ exercises: lifts }),
  "GET /squads": () => ({ squads }),
};

function renderAt(path: string, signedIn = false) {
  if (signedIn) state.session = fakeSession();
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

describe("Home for a visitor", () => {
  it("says what Spotter is and offers the two ways in, with no tab bar", async () => {
    mockApi({});
    renderAt("/");
    expect(await screen.findByRole("heading", { name: "Spotter" })).toBeInTheDocument();
    expect(screen.getByText(/remembers your last set/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/signup",
    );
    expect(screen.getByRole("link", { name: "Log in" })).toHaveAttribute("href", "/login");
    expect(screen.queryByRole("navigation", { name: "Main" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("Home for a signed in lifter", () => {
  it("greets by first name and lists recent lifts and squads", async () => {
    mockApi(base);
    renderAt("/", true);
    expect(await screen.findByRole("heading", { name: /, Om\.$/ })).toBeInTheDocument();
    const recent = await screen.findByRole("list", { name: "Recent lifts" });
    const squat = within(recent).getByRole("link", { name: /Barbell Squat/ });
    expect(squat).toHaveAttribute("href", "/progress?exercise=Barbell_Squat");
    expect(squat).toHaveTextContent(/12 sessions · 2 days ago/);
    expect(within(recent).getByRole("link", { name: /Barbell Deadlift/ })).toHaveTextContent(
      /1 session · 2 days ago/,
    );
    const mine = screen.getByRole("list", { name: "Your squads" });
    const iron = within(mine).getByRole("link", { name: /Purdue Iron/ });
    expect(iron).toHaveAttribute("href", "/squads/22222222-2222-4222-8222-222222222222");
    expect(iron).toHaveTextContent(/3 members/);
  });

  it("links to the workout history from the Logbook section", async () => {
    mockApi(base);
    renderAt("/", true);
    const logbook = await screen.findByRole("region", { name: "Logbook" });
    expect(within(logbook).getByRole("link", { name: /Workout history/ })).toHaveAttribute(
      "href",
      "/history",
    );
  });

  it("shows the five sections in the tab bar with Home marked current", async () => {
    mockApi(base);
    renderAt("/", true);
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const names = within(nav)
      .getAllByRole("link")
      .map((a) => a.textContent);
    expect(names).toEqual(["Home", "Workout", "Progress", "Squads", "Account"]);
    expect(within(nav).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  });

  it("starts a workout in one tap, once, and lands on the workout", async () => {
    let open = false;
    const api = mockApi({
      ...base,
      "GET /workouts/current": () => ({ workout: open ? WORKOUT : null, sets: [] }),
      "POST /workouts": () => {
        open = true;
        return { workout: WORKOUT, sets: [] };
      },
    });
    renderAt("/", true);
    const start = await screen.findByRole("button", { name: "Start workout" });
    // held back until Home knows there is no workout already open
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    fireEvent.click(start);
    expect(await screen.findByRole("button", { name: "Add exercise" })).toBeInTheDocument();
    expect(api.calls.filter((c) => c === "POST /workouts")).toHaveLength(1);
  });

  it("says so when a workout cannot be started and lets the lifter try again", async () => {
    mockApi({
      ...base,
      "POST /workouts": () => {
        throw new Error("offline");
      },
    });
    renderAt("/", true);
    const start = await screen.findByRole("button", { name: "Start workout" });
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not start a workout.");
    expect(start).toBeEnabled();
    expect(screen.getByRole("heading", { name: /, Om\.$/ })).toBeInTheDocument();
  });

  it("offers to resume when a workout is already open", async () => {
    mockApi({
      ...base,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: [
          { id: "s1", exercise_id: "Barbell_Squat", exercise_name: "Barbell Squat" },
          { id: "s2", exercise_id: "Barbell_Squat", exercise_name: "Barbell Squat" },
        ],
      }),
    });
    renderAt("/", true);
    const resume = await screen.findByRole("link", { name: "Resume workout" });
    expect(resume).toHaveAttribute("href", "/workout");
    expect(screen.getByText(/1 exercise · 2 sets/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start workout" })).toBeNull();
  });

  it("explains empty lists and points at the next step", async () => {
    mockApi({
      ...base,
      "GET /progress": () => ({ exercises: [] }),
      "GET /squads": () => ({ squads: [] }),
    });
    renderAt("/", true);
    expect(await screen.findByText(/No lifts yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create or join one" })).toHaveAttribute(
      "href",
      "/squads",
    );
  });

  it("offers a retry when something cannot load", async () => {
    let fail = true;
    mockApi({
      ...base,
      "GET /squads": () => {
        if (fail) throw new Error("down");
        return { squads };
      },
    });
    renderAt("/", true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load everything.");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("list", { name: "Your squads" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("This week on Home", () => {
  // the big number that sits above a label
  const figure = (region: HTMLElement, label: string) =>
    within(region).getByText(label).previousElementSibling;

  it("shows the sessions this week, the streak and the days the week covers", async () => {
    mockApi(base);
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    await waitFor(() => expect(week).toHaveTextContent("Mon 7 to Sun 13"));
    expect(figure(week, "Sessions")).toHaveTextContent(/^2$/);
    expect(figure(week, "Week streak")).toHaveTextContent(/^7$/);
    expect(within(week).getByText("7 weeks in a row with a workout.")).toBeInTheDocument();
    // it sits between the start button and the recent lifts
    const start = screen.getByRole("button", { name: "Start workout" });
    const recent = screen.getByRole("region", { name: "Recent lifts" });
    expect(start.compareDocumentPosition(week) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(week.compareDocumentPosition(recent) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("asks once, with the zone the device is set to", async () => {
    const api = mockApi(base);
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    await waitFor(() => expect(week).toHaveTextContent("Week streak"));
    const asked = api.fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith("/api/me/stats"));
    expect(asked).toHaveLength(1);
    // no zone is written here: the tests run in whatever zone the machine has
    expect(asked[0]).toMatch(/^\/api\/me\/stats\?tz=[A-Za-z][A-Za-z0-9_%.-]*$/);
  });

  // An old device setup can report a zone name the API refuses, such as "EST5EDT". Retry
  // would send the same name again, so Home asks once more without one instead.
  it("asks again without a zone when the API refuses the one the device reports", async () => {
    let asked = 0;
    const api = mockApi({
      ...base,
      "GET /me/stats": () => (++asked === 1 ? new Response("bad", { status: 400 }) : stats),
    });
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    await waitFor(() => expect(week).toHaveTextContent("Mon 7 to Sun 13"));
    expect(figure(week, "Sessions")).toHaveTextContent(/^2$/);
    expect(screen.queryByRole("alert")).toBeNull();
    const urls = api.fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url) => url.startsWith("/api/me/stats"));
    expect(urls).toHaveLength(2);
    expect(urls[0]).toMatch(/^\/api\/me\/stats\?tz=/);
    expect(urls[1]).toBe("/api/me/stats");
  });

  it("gives up after that one extra try and says so under the shared alert", async () => {
    const api = mockApi({
      ...base,
      "GET /me/stats": () => new Response("bad", { status: 400 }),
    });
    renderAt("/", true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load everything.");
    expect(await screen.findByRole("list", { name: "Recent lifts" })).toBeInTheDocument();
    expect(api.calls.filter((c) => c === "GET /me/stats")).toHaveLength(2);
    const week = screen.getByRole("region", { name: "This week" });
    expect(within(week).queryByText("Week streak")).toBeNull();
  });

  it("says how to keep a streak going when this week has no session yet", async () => {
    mockApi({
      ...base,
      "GET /me/stats": () => ({ ...stats, sessions_this_week: 0, streak_weeks: 6 }),
    });
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    expect(
      await within(week).findByText("Finish a workout by Sunday to keep the streak going."),
    ).toBeInTheDocument();
    expect(figure(week, "Sessions")).toHaveTextContent(/^0$/);
    expect(figure(week, "Week streak")).toHaveTextContent(/^6$/);
  });

  it("invites a first session when there is no streak", async () => {
    mockApi({
      ...base,
      "GET /me/stats": () => ({ ...stats, sessions_this_week: 0, streak_weeks: 0 }),
    });
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    expect(
      await within(week).findByText("No streak yet. Finish a workout this week to start one."),
    ).toBeInTheDocument();
    expect(figure(week, "Sessions")).toHaveTextContent(/^0$/);
    expect(figure(week, "Week streak")).toHaveTextContent(/^0$/);
  });

  it("writes one session in the singular and marks a new streak", async () => {
    mockApi({
      ...base,
      "GET /me/stats": () => ({ ...stats, sessions_this_week: 1, streak_weeks: 1 }),
    });
    renderAt("/", true);
    const week = await screen.findByRole("region", { name: "This week" });
    expect(await within(week).findByText("First week of a new streak.")).toBeInTheDocument();
    expect(figure(week, "Session")).toHaveTextContent(/^1$/);
    expect(within(week).queryByText("Sessions")).toBeNull();
  });

  it("leaves the section empty under the shared alert when the numbers cannot load", async () => {
    let fail = true;
    const api = mockApi({
      ...base,
      "GET /me/stats": () => {
        if (fail) throw new Error("down");
        return stats;
      },
    });
    renderAt("/", true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load everything.");
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    // only a refused zone is asked a second time, not an outage
    expect(api.calls.filter((call) => call === "GET /me/stats")).toHaveLength(1);
    expect(await screen.findByRole("list", { name: "Recent lifts" })).toBeInTheDocument();
    const week = screen.getByRole("region", { name: "This week" });
    expect(within(week).queryByText("Week streak")).toBeNull();
    expect(week).not.toHaveTextContent("Mon");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await within(week).findByText("Week streak")).toBeInTheDocument();
    expect(week).toHaveTextContent("Mon 7 to Sun 13");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("routing", () => {
  it("routes to the exercise library", async () => {
    mockApi({ "GET /exercises": () => ({ exercises: [] }) });
    renderAt("/exercises");
    expect(await screen.findByRole("heading", { name: "Exercises" })).toBeInTheDocument();
  });
});
