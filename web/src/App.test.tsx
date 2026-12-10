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
const base = {
  "GET /me": () => ({ display_name: "Om Singhal", weight_unit: "lb" }),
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

describe("routing", () => {
  it("routes to the exercise library", async () => {
    mockApi({ "GET /exercises": () => ({ exercises: [] }) });
    renderAt("/exercises");
    expect(await screen.findByRole("heading", { name: "Exercises" })).toBeInTheDocument();
  });
});
