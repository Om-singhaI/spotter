import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";

const first = {
  id: "11111111-1111-4111-8111-111111111111",
  started_at: "2026-10-19T10:00:00Z",
  finished_at: "2026-10-19T11:00:00Z",
  exercise_count: 1,
  set_count: 2,
  record_count: 1,
  volume_kg: 100,
};
const second = {
  ...first,
  id: "22222222-2222-4222-8222-222222222222",
  started_at: "2026-10-18T10:00:00Z",
  finished_at: "2026-10-18T11:00:00Z",
  record_count: 0,
};

const squatSet = {
  id: "set-1",
  exercise_id: "Barbell_Squat",
  exercise_name: "Barbell Squat",
  weight_kg: 61.235,
  reps: 8,
  rpe: null,
  is_warmup: false,
  e1rm_kg: 77.564,
  performed_at: "2026-10-19T10:05:00Z",
  records: [],
};

function renderHistory(signedIn = true) {
  if (signedIn) state.session = fakeSession();
  return render(
    <MemoryRouter initialEntries={["/history"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

// A handler may return a promise, to hold its answer back or to fail it later.
function mockRequests(
  handleHistory: (url: string) => unknown,
  handleDetail: (url: string) => unknown = () => ({ workout: first, sets: [] }),
  unit: "lb" | "kg" = "lb",
) {
  const requests: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      requests.push(url);
      if (url === "/api/me") return Response.json({ weight_unit: unit });
      if (url.startsWith("/api/workouts/history")) return Response.json(await handleHistory(url));
      if (url.startsWith("/api/workouts/")) return Response.json(await handleDetail(url));
      return Response.json({ error: "not found" }, { status: 404 });
    }),
  );
  return requests;
}

// An answer the test gives when it chooses, so requests can finish out of order.
function held() {
  let answer!: (body: unknown) => void;
  let fail!: () => void;
  const promise = new Promise<unknown>((resolve, reject) => {
    answer = resolve;
    fail = () => reject(new Error("network failure"));
  });
  return { promise, answer, fail };
}

// Lets every pending promise callback run, the state updates they make included.
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Workout history", () => {
  it("shows an empty state for users without completed workouts", async () => {
    mockRequests(() => ({ workouts: [], has_more: false }));
    renderHistory();
    expect(await screen.findByText("No completed workouts yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Log a workout" })).toHaveAttribute("href", "/workout");
  });

  it("lists summaries and loads an individual workout with sets and records", async () => {
    const requests = mockRequests(
      () => ({ workouts: [first], has_more: false }),
      () => ({
        workout: first,
        sets: [
          {
            id: "set-1",
            exercise_id: "Barbell_Squat",
            exercise_name: "Barbell Squat",
            weight_kg: 61.235,
            reps: 8,
            rpe: null,
            is_warmup: false,
            e1rm_kg: 77.564,
            performed_at: "2026-10-19T10:05:00Z",
            records: ["max_weight"],
          },
        ],
      }),
    );
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    expect(within(list).getByText(/1 exercise · 2 sets · 1 record/)).toBeInTheDocument();
    expect(within(list).getByText("220.5 lb")).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    expect(await screen.findByText("Barbell Squat")).toBeInTheDocument();
    expect(screen.getByText("135 lb × 8")).toBeInTheDocument();
    expect(screen.getByText(/PR/)).toHaveTextContent("PR: heaviest weight");
    expect(requests).toContain(`/api/workouts/${first.id}`);
    fireEvent.click(within(list).getByRole("button", { name: /Hide/ }));
    expect(screen.queryByText("Barbell Squat")).not.toBeInTheDocument();
  });

  it("loads the next page when more completed workouts exist", async () => {
    const requests = mockRequests((url) =>
      url.includes("offset=0")
        ? { workouts: [first], has_more: true }
        : { workouts: [second], has_more: false },
    );
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(within(list).getAllByRole("button")).toHaveLength(2));
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
    expect(requests).toContain("/api/workouts/history?limit=20&offset=1");
  });

  it("displays kilograms, warmup sets, and separate exercises", async () => {
    mockRequests(
      () => ({ workouts: [first], has_more: false }),
      () => ({
        workout: first,
        sets: [
          {
            id: "warmup-1",
            exercise_id: "Barbell_Squat",
            exercise_name: "Barbell Squat",
            weight_kg: 20,
            reps: 10,
            rpe: null,
            is_warmup: true,
            e1rm_kg: 26.7,
            performed_at: "2026-10-19T10:05:00Z",
            records: [],
          },
          {
            id: "working-1",
            exercise_id: "Barbell_Squat",
            exercise_name: "Barbell Squat",
            weight_kg: 100,
            reps: 3,
            rpe: null,
            is_warmup: false,
            e1rm_kg: 110,
            performed_at: "2026-10-19T10:10:00Z",
            records: ["max_weight"],
          },
          {
            id: "bench-1",
            exercise_id: "Barbell_Bench_Press",
            exercise_name: "Barbell Bench Press",
            weight_kg: 60,
            reps: 5,
            rpe: null,
            is_warmup: false,
            e1rm_kg: 70,
            performed_at: "2026-10-19T10:15:00Z",
            records: [],
          },
        ],
      }),
      "kg",
    );
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    expect(await screen.findByText("Barbell Squat")).toBeInTheDocument();
    expect(screen.getByText("Barbell Bench Press")).toBeInTheDocument();
    expect(screen.getByText("20 kg × 10")).toBeInTheDocument();
    expect(screen.getByText("warmup")).toBeInTheDocument();
    expect(screen.getByText("100 kg × 3")).toBeInTheDocument();
    expect(screen.getByText("60 kg × 5")).toBeInTheDocument();
    expect(screen.getByText("100 kg")).toBeInTheDocument();
    expect(screen.getByText(/PR/)).toHaveTextContent("PR: heaviest weight");
  });

  it("shows a load error instead of an empty history when the API fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/me"
          ? Response.json({ weight_unit: "lb" })
          : Response.json({ error: "unavailable" }, { status: 503 }),
      ),
    );
    renderHistory();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load workout history.");
    expect(screen.queryByText("No completed workouts yet.")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Completed workouts" })).not.toBeInTheDocument();
  });

  it("shows a retry button if loading workout details fails", async () => {
    let detailAttempts = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/me") return Response.json({ weight_unit: "lb" });
        if (url.startsWith("/api/workouts/history"))
          return Response.json({ workouts: [first], has_more: false });
        if (url === `/api/workouts/${first.id}`) {
          detailAttempts++;
          return detailAttempts === 1
            ? Response.json({ error: "try again" }, { status: 503 })
            : Response.json({
                workout: first,
                sets: [
                  {
                    id: "set-1",
                    exercise_id: "Barbell_Squat",
                    exercise_name: "Barbell Squat",
                    weight_kg: 61.235,
                    reps: 8,
                    rpe: null,
                    is_warmup: false,
                    e1rm_kg: 77.564,
                    performed_at: "2026-10-19T10:05:00Z",
                    records: [],
                  },
                ],
              });
        }
        return Response.json({ error: "not found" }, { status: 404 });
      }),
    );
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load workout details.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(await screen.findByText("Barbell Squat")).toBeInTheDocument();
    expect(detailAttempts).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses cached details when reopening an already loaded workout", async () => {
    const requests = mockRequests(
      () => ({ workouts: [first], has_more: false }),
      () => ({
        workout: first,
        sets: [
          {
            id: "set-1",
            exercise_id: "Barbell_Squat",
            exercise_name: "Barbell Squat",
            weight_kg: 61.235,
            reps: 8,
            rpe: null,
            is_warmup: false,
            e1rm_kg: 77.564,
            performed_at: "2026-10-19T10:05:00Z",
            records: [],
          },
        ],
      }),
    );
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    expect(await screen.findByText("Barbell Squat")).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: /Hide/ }));
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    expect(await screen.findByText("Barbell Squat")).toBeInTheDocument();
    expect(requests.filter((url) => url === `/api/workouts/${first.id}`)).toHaveLength(1);
  });

  it("keeps loaded workouts visible when loading more fails", async () => {
    const requests = mockRequests((url) => {
      if (url.includes("offset=0")) return { workouts: [first], has_more: true };
      throw new Error("network failure");
    });
    renderHistory();
    const list = await screen.findByRole("list", {
      name: "Completed workouts",
    });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load more workouts.");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Load more" })).toBeEnabled();
    expect(requests).toContain("/api/workouts/history?limit=20&offset=1");
  });

  it("does not duplicate workouts when pagination overlaps a previous page", async () => {
    const requests = mockRequests((url) =>
      url.includes("offset=0")
        ? { workouts: [first], has_more: true }
        : { workouts: [first, second], has_more: false },
    );
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(within(list).getAllByRole("button")).toHaveLength(2));
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(requests).toContain("/api/workouts/history?limit=20&offset=1");
  });

  it("displays a start time to distinguish workouts completed on the same date", async () => {
    const sameDay = {
      ...second,
      started_at: "2026-10-19T13:00:00Z",
      finished_at: "2026-10-19T14:00:00Z",
    };
    mockRequests(() => ({ workouts: [first, sameDay], has_more: false }));
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    const buttons = within(list).getAllByRole("button");
    const firstTime = new Date(first.started_at).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    const secondTime = new Date(sameDay.started_at).toLocaleTimeString(undefined, {
      hour: "numeric",
      minute: "2-digit",
    });
    expect(buttons[0]).toHaveTextContent(firstTime);
    expect(buttons[1]).toHaveTextContent(secondTime);
    expect(firstTime).not.toBe(secondTime);
  });

  it("sits in the app shell under the History title", async () => {
    mockRequests(() => ({ workouts: [first], has_more: false }));
    renderHistory();
    expect(await screen.findByRole("heading", { level: 1, name: "History" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Main" })).toBeInTheDocument();
  });

  it("retries the first page after a failed load", async () => {
    let attempts = 0;
    mockRequests(() => {
      attempts++;
      if (attempts === 1) throw new Error("network failure");
      return { workouts: [first], has_more: false };
    });
    renderHistory();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load workout history.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(await screen.findByRole("list", { name: "Completed workouts" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(attempts).toBe(2);
  });

  it("shows a logged weight exactly and a bodyweight set as it was logged", async () => {
    const set = {
      id: "set-1",
      exercise_id: "Barbell_Squat",
      exercise_name: "Barbell Squat",
      weight_kg: 78.199,
      reps: 5,
      rpe: null,
      is_warmup: false,
      e1rm_kg: 91.232,
      performed_at: "2026-10-19T10:05:00Z",
      records: [],
    };
    mockRequests(
      () => ({ workouts: [first], has_more: false }),
      () => ({
        workout: first,
        sets: [
          set,
          {
            ...set,
            id: "set-2",
            exercise_id: "Pullups",
            exercise_name: "Pullups",
            weight_kg: 0,
            reps: 10,
            e1rm_kg: 0,
          },
        ],
      }),
    );
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    fireEvent.click(within(list).getByRole("button", { name: /View/ }));
    // 78.199 kg is 172.4 lb; rounding it like a bar would say 172.5
    expect(await screen.findByText("172.4 lb × 5")).toBeInTheDocument();
    expect(screen.getByText("0 lb × 10")).toBeInTheDocument();
  });

  it("shows the load error with Retry when the profile cannot be read", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url === "/api/me"
          ? Response.json({ error: "unavailable" }, { status: 500 })
          : Response.json({ workouts: [first], has_more: false }),
      ),
    );
    renderHistory();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load workout history.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Completed workouts" })).not.toBeInTheDocument();
  });

  it("sends a signed out visitor to Log in without asking the API", async () => {
    const requests = mockRequests(() => ({ workouts: [first], has_more: false }));
    renderHistory(false);
    expect(await screen.findByRole("heading", { name: "Log in" })).toBeInTheDocument();
    expect(requests).toEqual([]);
  });

  it("leaves out a zero record count and says so when a workout has no sets", async () => {
    mockRequests(() => ({ workouts: [second], has_more: false }));
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    const row = within(list).getByRole("button", { name: /View/ });
    expect(row).toHaveTextContent("1 exercise · 2 sets");
    expect(row).not.toHaveTextContent(/record/);
    expect(row).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(row);
    expect(await screen.findByText("No sets recorded.")).toBeInTheDocument();
    expect(row).toHaveAttribute("aria-expanded", "true");
  });

  it("adds the year to a workout from another year", async () => {
    const now = new Date();
    const recent = { ...first, started_at: now.toISOString() };
    const old = {
      ...second,
      started_at: new Date(now.getTime() - 400 * 86_400_000).toISOString(),
    };
    mockRequests(() => ({ workouts: [recent, old], has_more: false }));
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    const [recentRow, oldRow] = within(list).getAllByRole("button");
    const day = (iso: string, year?: "numeric") =>
      new Date(iso).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year,
      });
    expect(recentRow).toHaveTextContent(day(recent.started_at));
    expect(recentRow).not.toHaveTextContent(day(recent.started_at, "numeric"));
    expect(oldRow).toHaveTextContent(day(old.started_at, "numeric"));
  });

  it("asks for each further page where the last one ended", async () => {
    const workout = (n: number) => ({
      ...second,
      id: `00000000-0000-4000-8000-00000000000${n}`,
    });
    const requests = mockRequests((url) => {
      const offset = Number(url.split("offset=")[1]);
      return { workouts: [workout(offset), workout(offset + 1)], has_more: offset < 4 };
    });
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(4));
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(6));
    expect(requests.filter((url) => url.includes("/workouts/history"))).toEqual([
      "/api/workouts/history?limit=20&offset=0",
      "/api/workouts/history?limit=20&offset=2",
      "/api/workouts/history?limit=20&offset=4",
    ]);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("clears the Load more error and holds the button while the next try is out", async () => {
    const retry = held();
    let asked = 0;
    mockRequests((url) => {
      if (url.includes("offset=0")) return { workouts: [first], has_more: true };
      asked++;
      if (asked === 1) throw new Error("network failure");
      return retry.promise;
    });
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load more workouts.");
    fireEvent.click(screen.getByRole("button", { name: "Load more" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Loading…" })).toBeDisabled();
    retry.answer({ workouts: [second], has_more: false });
    await waitFor(() => expect(within(list).getAllByRole("listitem")).toHaveLength(2));
    expect(asked).toBe(2);
  });

  it("keeps the error and Retry on the open workout when an earlier request fails late", async () => {
    const slow = held();
    mockRequests(
      () => ({ workouts: [first, second], has_more: false }),
      (url) => {
        if (url.endsWith(first.id)) return slow.promise;
        throw new Error("network failure");
      },
    );
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    const [firstRow, secondRow] = within(list).getAllByRole("button");
    fireEvent.click(firstRow);
    expect(within(list).getByRole("status")).toHaveTextContent("Loading…");
    fireEvent.click(secondRow);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load workout details.");
    slow.fail();
    await settle();
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load workout details.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows no error over sets that loaded when an earlier request fails late", async () => {
    const slow = held();
    let asked = 0;
    mockRequests(
      () => ({ workouts: [first], has_more: false }),
      () => {
        asked++;
        return asked === 1 ? slow.promise : { workout: first, sets: [squatSet] };
      },
    );
    renderHistory();
    const list = await screen.findByRole("list", { name: "Completed workouts" });
    const row = within(list).getByRole("button");
    // View, Hide, View: the second request answers while the first is still out
    fireEvent.click(row);
    fireEvent.click(row);
    fireEvent.click(row);
    expect(await screen.findByText("135 lb × 8")).toBeInTheDocument();
    slow.fail();
    await settle();
    expect(asked).toBe(2);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("135 lb × 8")).toBeInTheDocument();
  });
});
