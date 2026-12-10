import { describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthProvider } from "../auth/AuthProvider";
import App from "../App";
import { fakeSession, state } from "../test/fakeSupabase";
import { mockApi } from "../test/mockApi";
import type { WorkoutSet } from "../workout/types";
import { estimateOneRepMaxKg } from "../lib/units";

const WORKOUT = {
  id: "11111111-1111-4111-8111-111111111111",
  started_at: "2026-10-19T10:00:00Z",
  finished_at: null,
};
const squatSet = (
  id: string,
  weight_kg: number,
  reps: number,
  records: string[] = [],
): WorkoutSet => ({
  id,
  exercise_id: "Barbell_Squat",
  exercise_name: "Barbell Squat",
  weight_kg,
  reps,
  rpe: null,
  is_warmup: false,
  e1rm_kg: estimateOneRepMaxKg(weight_kg, reps),
  performed_at: "2026-10-19T10:05:00Z",
  records,
});

function renderWorkout() {
  state.session = fakeSession();
  return render(
    <MemoryRouter initialEntries={["/workout"]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>,
  );
}

const me = {
  id: "x",
  display_name: "Ana",
  weight_unit: "lb",
  share_numbers: false,
  email: "ana@example.com",
};

describe("WorkoutPage", () => {
  it("offers to start when nothing is open, then shows the open workout", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: null, sets: [] }),
      "POST /workouts": () => ({ workout: WORKOUT, sets: [] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Start a workout" }));
    expect(await screen.findByRole("button", { name: "Add exercise" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Finish workout" })).toBeInTheDocument();
  });

  it("groups the open workout's sets by exercise in the user's unit", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: [squatSet("s1", 61.235, 8), squatSet("s2", 61.235, 8)],
      }),
    });
    renderWorkout();
    const list = await screen.findByRole("list", { name: "Exercises in this workout" });
    expect(within(list).getByText("Barbell Squat")).toBeInTheDocument();
    expect(within(list).getByText(/2 sets · best 135 lb/)).toBeInTheDocument();
  });

  it("leaves warmups and bodyweight sets out of the list's best", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: [
          { ...squatSet("s1", 83.915, 5), is_warmup: true },
          squatSet("s2", 70.307, 8),
          {
            ...squatSet("p1", 0, 10),
            exercise_id: "Pullups",
            exercise_name: "Pullups",
          },
        ],
      }),
    });
    renderWorkout();
    const list = await screen.findByRole("list", { name: "Exercises in this workout" });
    // 185 lb was the warmup; the working set was 155
    expect(within(list).getByText(/2 sets · best 155 lb/)).toBeInTheDocument();
    expect(within(list).getByText(/^1 set$/)).toBeInTheDocument();
    expect(within(list).queryByText(/best 0 lb/)).toBeNull();
  });

  it("shows last session as the ghost row and logs a new set", async () => {
    const logged: unknown[] = [];
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [squatSet("g1", 61.235, 8)] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/sets": (body) => {
        logged.push(body);
        return { set: squatSet("s9", 63.503, 9) };
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    const last = await screen.findByRole("list", { name: "Last session" });
    expect(within(last).getByText(/135 lb × 8/)).toBeInTheDocument();
    // the form was prefilled from the ghost row
    const weight = screen.getByLabelText(/Weight/) as HTMLInputElement;
    const reps = screen.getByLabelText("Reps") as HTMLInputElement;
    await waitFor(() => expect(weight.value).toBe("135"));
    expect(reps.value).toBe("8");
    fireEvent.change(weight, { target: { value: "140" } });
    fireEvent.change(reps, { target: { value: "9" } });
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    await waitFor(() => expect(logged).toHaveLength(1));
    expect(logged[0]).toEqual({
      exercise_id: "Barbell_Squat",
      weight: 140,
      unit: "lb",
      reps: 9,
      is_warmup: false,
    });
    const today = screen.getByRole("list", { name: "Today" });
    expect(within(today).getByText(/140 lb × 9/)).toBeInTheDocument();
  });

  it("nudges the weight by two and a half for a kilogram lifter and logs what the stepper shows", async () => {
    const logged: unknown[] = [];
    mockApi({
      "GET /me": () => ({ ...me, weight_unit: "kg" }),
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [squatSet("g1", 60, 8)] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/sets": (body) => {
        logged.push(body);
        return { set: squatSet("s9", 62.5, 9) };
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    const weight = (await screen.findByLabelText("Weight (kg)")) as HTMLInputElement;
    const reps = screen.getByLabelText("Reps") as HTMLInputElement;
    await waitFor(() => expect(weight.value).toBe("60"));
    expect(screen.queryByRole("button", { name: "Plus 5 lb" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Plus 2.5 kg" }));
    expect(weight.value).toBe("62.5");
    fireEvent.click(screen.getByRole("button", { name: "Plus 1 rep" }));
    expect(reps.value).toBe("9");
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    await waitFor(() => expect(logged).toHaveLength(1));
    expect(logged[0]).toEqual({
      exercise_id: "Barbell_Squat",
      weight: 62.5,
      unit: "kg",
      reps: 9,
      is_warmup: false,
    });
  });

  it("says it is the first time when there is no earlier session", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Bench_Dips", name: "Bench Dips" }] }),
      "GET /exercises/Bench_Dips/ghost": () => ({ sets: [] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Bench Dips" }));
    expect(await screen.findByText(/First time doing this/)).toBeInTheDocument();
  });

  it("finishes after a confirming second tap and reports what was saved", async () => {
    const { calls } = mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [squatSet("s1", 61.235, 8)] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/finish": () => ({
        workout: { ...WORKOUT, finished_at: "2026-10-19T11:00:00Z" },
        discarded: false,
      }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Finish workout" }));
    // first tap only asks for confirmation
    expect(calls).not.toContain("POST /workouts/11111111-1111-4111-8111-111111111111/finish");
    fireEvent.click(screen.getByRole("button", { name: "Tap again to finish" }));
    expect(await screen.findByRole("status")).toHaveTextContent("1 set across 1 exercise");
    expect(calls).toContain("POST /workouts/11111111-1111-4111-8111-111111111111/finish");
    expect(screen.getByRole("button", { name: "Start a workout" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says so when an empty workout is discarded", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/finish": () => ({
        workout: null,
        discarded: true,
      }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Finish workout" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Nothing was logged");
  });

  it("removes a set after a confirming second tap", async () => {
    let removed = false;
    const { calls } = mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: removed
          ? [squatSet("s1", 61.235, 8)]
          : [squatSet("s1", 61.235, 8), squatSet("s2", 61.235, 7)],
      }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [] }),
      "DELETE /sets/s2": () => {
        removed = true;
        return undefined;
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: /Barbell Squat/ }));
    const today = await screen.findByRole("list", { name: "Today" });
    expect(within(today).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove set 2" }));
    expect(calls).not.toContain("DELETE /sets/s2");
    fireEvent.click(screen.getByRole("button", { name: "Confirm removing set 2" }));
    await waitFor(() => expect(calls).toContain("DELETE /sets/s2"));
    await waitFor(() => expect(within(today).getAllByRole("listitem")).toHaveLength(1));
  });

  it("prefills from today's last set rather than the ghost row", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [squatSet("s1", 65.771, 6)] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [squatSet("g1", 61.235, 8)] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: /Barbell Squat/ }));
    const weight = (await screen.findByLabelText(/Weight/)) as HTMLInputElement;
    await waitFor(() => expect(weight.value).toBe("145"));
    expect((screen.getByLabelText("Reps") as HTMLInputElement).value).toBe("6");
  });

  it("prefills an off grid weight exactly, so logging it again stores the same lift", async () => {
    const posted: unknown[] = [];
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      // 172.4 lb, as typed from a scale, is stored as 78.199 kg
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [squatSet("g1", 78.199, 8)] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/sets": (body) => {
        posted.push(body);
        return { set: squatSet("s1", 78.199, 8) };
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    const weight = (await screen.findByLabelText(/Weight/)) as HTMLInputElement;
    await waitFor(() => expect(weight.value).toBe("172.4"));
    expect(
      within(screen.getByRole("list", { name: "Last session" })).getByText(/172.4 lb × 8/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ weight: 172.4, unit: "lb", reps: 8 });
  });

  it("prefills a third decimal when two would relog a different weight", async () => {
    const posted: unknown[] = [];
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      // 45 kg is 99.208 lb; 99.21 would be stored a gram heavier
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [squatSet("g1", 45, 5)] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/sets": (body) => {
        posted.push(body);
        return { set: squatSet("s1", 45, 5) };
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    const weight = (await screen.findByLabelText(/Weight/)) as HTMLInputElement;
    await waitFor(() => expect(weight.value).toBe("99.208"));
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ weight: 99.208, unit: "lb", reps: 5 });
  });

  it("shows an off grid weight as it was lifted in the list and on the best line", async () => {
    mockApi({
      "GET /me": () => me,
      // 172.4 lb; rounded to a plate it would read 172.5
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [squatSet("s1", 78.199, 8)] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [] }),
      "GET /exercises/Barbell_Squat/best": () => ({
        best: {
          best_e1rm_kg: 99.052,
          best_weight_kg: 78.199,
          best_set: { weight_kg: 78.199, reps: 8, performed_at: "2026-10-19T10:05:00Z" },
        },
      }),
    });
    renderWorkout();
    const list = await screen.findByRole("list", { name: "Exercises in this workout" });
    expect(within(list).getByText(/1 set · best 172.4 lb/)).toBeInTheDocument();
    fireEvent.click(within(list).getByRole("button", { name: /Barbell Squat/ }));
    expect(await screen.findByText(/Best est\. 1RM 218.5 lb \(172.4 lb × 8\)/)).toBeInTheDocument();
  });

  it("reports when last session cannot be loaded instead of claiming a first time", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    expect(await screen.findByText(/Could not load last session/)).toBeInTheDocument();
    expect(screen.queryByText(/First time doing this/)).not.toBeInTheDocument();
  });

  it("keeps the form hidden until the unit is known", async () => {
    mockApi({
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
    });
    renderWorkout();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your settings.");
    expect(screen.queryByRole("button", { name: "Add exercise" })).not.toBeInTheDocument();
  });

  it("tells the picker user when nothing matches", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    expect(await screen.findByText("Nothing matches that.")).toBeInTheDocument();
    // the API refuses a longer search, so the box does not take one
    expect(screen.getByLabelText("Search the library")).toHaveAttribute("maxlength", "60");
  });

  it("keeps saying the settings failed after Start a workout, and Retry loads them", async () => {
    let asked = 0;
    mockApi({
      "GET /me": () => {
        if (asked++ === 0) throw new Error("down");
        return me;
      },
      "GET /workouts/current": () => ({ workout: null, sets: [] }),
      "POST /workouts": () => ({ workout: WORKOUT, sets: [] }),
    });
    renderWorkout();
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load your settings.");
    fireEvent.click(screen.getByRole("button", { name: "Start a workout" }));
    await screen.findByText(/^Started /);
    expect(screen.getByRole("alert")).toHaveTextContent("Could not load your settings.");
    expect(screen.queryByText("Loading your settings…")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("button", { name: "Add exercise" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("celebrates a record, badges the set, and reloads the best line", async () => {
    let best: unknown = null;
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [] }),
      "GET /exercises/Barbell_Squat/best": () => ({ best }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/sets": () => {
        best = {
          best_e1rm_kg: 77.564,
          best_weight_kg: 61.235,
          best_set: { weight_kg: 61.235, reps: 8, performed_at: "2026-10-19T10:05:00Z" },
        };
        return { set: squatSet("s9", 61.235, 8, ["max_e1rm", "max_weight"]) };
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    expect(await screen.findByText("No estimated one rep max yet.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Weight/), { target: { value: "135" } });
    fireEvent.change(screen.getByLabelText("Reps"), { target: { value: "8" } });
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    expect(
      await screen.findByText(/New record: best estimated one rep max, heaviest weight/),
    ).toBeInTheDocument();
    expect(await screen.findByText(/Best est\. 1RM 171 lb \(135 lb × 8\)/)).toBeInTheDocument();
    const today = screen.getByRole("list", { name: "Today" });
    expect(within(today).getByText(/PR/)).toHaveTextContent(
      "PR: best estimated one rep max, heaviest weight",
    );
  });

  it("reports when the best cannot be loaded instead of claiming there is none", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [{ id: "Barbell_Squat", name: "Barbell Squat" }] }),
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [] }),
      "GET /exercises/Barbell_Squat/best": () => {
        throw new Error("boom");
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: "Barbell Squat" }));
    expect(await screen.findByText(/Could not load your best/)).toBeInTheDocument();
  });

  it("reloads the workout after a delete so recomputed records show", async () => {
    let deleted = false;
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () =>
        deleted
          ? { workout: WORKOUT, sets: [squatSet("s2", 61.235, 7, ["max_e1rm", "max_weight"])] }
          : {
              workout: WORKOUT,
              sets: [
                squatSet("s1", 61.235, 8, ["max_e1rm", "max_weight"]),
                squatSet("s2", 61.235, 7),
              ],
            },
      "GET /exercises/Barbell_Squat/ghost": () => ({ sets: [] }),
      "DELETE /sets/s1": () => {
        deleted = true;
        return undefined;
      },
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: /Barbell Squat/ }));
    const today = await screen.findByRole("list", { name: "Today" });
    expect(within(today).getAllByRole("listitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Remove set 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm removing set 1" }));
    await waitFor(() => expect(within(today).getAllByRole("listitem")).toHaveLength(1));
    // the remaining set inherited the records once the server recomputed them
    await waitFor(() => expect(within(today).getByText(/PR/)).toBeInTheDocument());
  });

  it("counts records in the finish summary", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: [squatSet("s1", 61.235, 8, ["max_weight"]), squatSet("s2", 61.235, 7)],
      }),
      "POST /workouts/11111111-1111-4111-8111-111111111111/finish": () => ({
        workout: { ...WORKOUT, finished_at: "x" },
        discarded: false,
      }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Finish workout" }));
    fireEvent.click(screen.getByRole("button", { name: "Tap again to finish" }));
    expect(await screen.findByRole("status")).toHaveTextContent(
      "2 sets across 1 exercise, 1 new record, saved.",
    );
  });
});

describe("plate line", () => {
  const POST = "POST /workouts/11111111-1111-4111-8111-111111111111/sets";

  async function openLift(
    exercise: { id: string; name: string; equipment?: string | null },
    profile: object = me,
    ghost: WorkoutSet[] = [],
    extra: Record<string, (body?: unknown) => unknown> = {},
  ) {
    mockApi({
      "GET /me": () => profile,
      "GET /workouts/current": () => ({ workout: WORKOUT, sets: [] }),
      "GET /exercises": () => ({ exercises: [exercise] }),
      [`GET /exercises/${exercise.id}/ghost`]: () => ({ sets: ghost }),
      ...extra,
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: "Add exercise" }));
    fireEvent.click(await screen.findByRole("button", { name: exercise.name }));
    return (await screen.findByLabelText(/Weight/)) as HTMLInputElement;
  }

  it("shows the plates for each side of a 45 lb bar as the weight is typed", async () => {
    const weight = await openLift({
      id: "Barbell_Squat",
      name: "Barbell Squat",
      equipment: "barbell",
    });
    const plates = screen.getByRole("region", { name: "Plate calculator" });
    expect(within(plates).getByText("Each side · 45 lb bar")).toBeInTheDocument();
    expect(within(plates).getByText("Enter a weight to see the plates.")).toBeInTheDocument();
    fireEvent.change(weight, { target: { value: "225" } });
    expect(within(plates).getByText("2 × 45")).toBeInTheDocument();
    expect(within(plates).queryByText(/Nearest load/)).toBeNull();
    fireEvent.change(weight, { target: { value: "185" } });
    expect(within(plates).getByText("45 + 25")).toBeInTheDocument();
    fireEvent.change(weight, { target: { value: "45" } });
    expect(within(plates).getByText("No plates, just the bar.")).toBeInTheDocument();
    fireEvent.change(weight, { target: { value: "30" } });
    expect(within(plates).getByText("Lighter than the 45 lb bar.")).toBeInTheDocument();
    // past the 5000 the calculator stops at
    fireEvent.change(weight, { target: { value: "6000" } });
    expect(within(plates).getByText("Cannot work out plates for that weight.")).toBeInTheDocument();
  });

  it("goes by the library's equipment, not the name, and gives the nearest load", async () => {
    const weight = await openLift({
      id: "Romanian_Deadlift",
      name: "Romanian Deadlift",
      equipment: "barbell",
    });
    const plates = screen.getByRole("region", { name: "Plate calculator" });
    fireEvent.change(weight, { target: { value: "139" } });
    expect(within(plates).getByText("45 + 2.5")).toBeInTheDocument();
    expect(within(plates).getByText("Nearest load is 140 lb, 1 lb over.")).toBeInTheDocument();
    fireEvent.change(weight, { target: { value: "137" } });
    expect(within(plates).getByText("Nearest load is 135 lb, 2 lb under.")).toBeInTheDocument();
    // the box is only read: the suggestion never replaces what was typed
    expect(weight.value).toBe("137");
  });

  it("is left off lifts that do not use a barbell", async () => {
    await openLift({ id: "Barbell_Curl_EZ", name: "EZ Barbell Curl", equipment: "e-z curl bar" });
    expect(screen.queryByRole("region", { name: "Plate calculator" })).toBeNull();
    cleanup();
    await openLift({ id: "Bench_Dips", name: "Bench Dips", equipment: "body only" });
    expect(screen.queryByRole("region", { name: "Plate calculator" })).toBeNull();
  });

  it("is still there when a lift is reopened from the workout list", async () => {
    mockApi({
      "GET /me": () => me,
      "GET /workouts/current": () => ({
        workout: WORKOUT,
        sets: [
          {
            ...squatSet("s1", 61.235, 8),
            exercise_id: "Romanian_Deadlift",
            exercise_name: "Romanian Deadlift",
            exercise_equipment: "barbell",
          },
        ],
      }),
      "GET /exercises/Romanian_Deadlift/ghost": () => ({ sets: [] }),
    });
    renderWorkout();
    fireEvent.click(await screen.findByRole("button", { name: /Romanian Deadlift/ }));
    const plates = await screen.findByRole("region", { name: "Plate calculator" });
    // prefilled from today's set, 135 lb
    expect(await within(plates).findByText("45")).toBeInTheDocument();
  });

  it("follows a switch to kilograms: same lift, kilogram bar and plates, same grams logged", async () => {
    const posted: { weight: number; unit: string }[] = [];
    // logged as 135 lb before the switch, so it is stored as 61.235 kg
    const weight = await openLift(
      { id: "Barbell_Squat", name: "Barbell Squat", equipment: "barbell" },
      { ...me, weight_unit: "kg" },
      [squatSet("g1", 61.235, 8)],
      {
        [POST]: (body) => {
          posted.push(body as { weight: number; unit: string });
          return { set: squatSet("s1", 61.235, 8) };
        },
      },
    );
    const last = await screen.findByRole("list", { name: "Last session" });
    expect(within(last).getByText(/61\.235 kg × 8/)).toBeInTheDocument();
    await waitFor(() => expect(weight.value).toBe("61.235"));
    const plates = screen.getByRole("region", { name: "Plate calculator" });
    expect(within(plates).getByText("Each side · 20 kg bar")).toBeInTheDocument();
    expect(within(plates).getByText("20 + 0.5")).toBeInTheDocument();
    expect(within(plates).getByText("Nearest load is 61 kg, 0.235 kg under.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Log set" }));
    await waitFor(() => expect(posted).toHaveLength(1));
    // the API stores round(kg * 1000) grams: the same 61235 as before, so no record
    expect(posted[0]).toMatchObject({ weight: 61.235, unit: "kg" });
    expect(Math.round(posted[0].weight * 1000)).toBe(61235);
    // one tap on the stepper lands on a weight the kilogram plates load exactly
    fireEvent.change(weight, { target: { value: "60" } });
    fireEvent.click(screen.getByRole("button", { name: "Plus 2.5 kg" }));
    expect(within(plates).getByText("20 + 1.25")).toBeInTheDocument();
    expect(within(plates).queryByText(/Nearest load/)).toBeNull();
  });
});
