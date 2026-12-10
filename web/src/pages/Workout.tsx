import { useCallback, useEffect, useState } from "react";
import { ArrowRight, ChevronRight, Plus } from "lucide-react";
import { apiGet, apiPost } from "../lib/api";
import type { Unit } from "../lib/units";
import { formatLifted } from "../lib/units";
import ExercisePanel from "../workout/ExercisePanel";
import ExercisePicker from "../workout/ExercisePicker";
import Page from "../ui/Page";
import Section from "../ui/Section";
import {
  groupByExercise,
  startedLabel,
  type CurrentWorkout,
  type ExercisePick,
  type WorkoutSet,
} from "../workout/types";

type Me = { weight_unit: Unit };
type Summary = { exercises: number; sets: number; records: number; discarded: boolean };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const today = () =>
  new Date().toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });

// The heaviest working set of an exercise today. Warmups are left out here as they are for
// records and charts, and a bodyweight set has no weight to call a best.
function bestWeight(sets: WorkoutSet[]): number | null {
  const loaded = sets.filter((s) => !s.is_warmup && s.weight_kg > 0);
  return loaded.length > 0 ? Math.max(...loaded.map((s) => s.weight_kg)) : null;
}

export default function WorkoutPage() {
  // null until the profile answers, so a kg lifter never sees or logs in pounds
  const [unit, setUnit] = useState<Unit | null>(null);
  const [current, setCurrent] = useState<CurrentWorkout | null>(null);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<ExercisePick | null>(null);
  const [finished, setFinished] = useState<Summary | null>(null);
  const [starting, setStarting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // kept apart from error, which the next tap clears: without the unit nothing can be
  // logged, and that has to stay said until it loads
  const [settingsFailed, setSettingsFailed] = useState(false);

  const loadUnit = useCallback(() => {
    setSettingsFailed(false);
    apiGet<Me>("/me")
      .then((me) => setUnit(me.weight_unit))
      .catch(() => setSettingsFailed(true));
  }, []);

  useEffect(() => {
    loadUnit();
    apiGet<CurrentWorkout>("/workouts/current")
      .then(setCurrent)
      .catch(() => setError("Could not load your workout."));
  }, [loadUnit]);

  async function start() {
    if (starting) return;
    setStarting(true);
    setError(null);
    try {
      setCurrent(await apiPost<CurrentWorkout>("/workouts"));
      setFinished(null);
    } catch {
      setError("Could not start a workout.");
    } finally {
      setStarting(false);
    }
  }

  // Finishing is a two step tap when sets exist, since there is no way to reopen a workout.
  async function finish() {
    if (!current?.workout || finishing) return;
    if (current.sets.length > 0 && !confirmFinish) {
      setConfirmFinish(true);
      setTimeout(() => setConfirmFinish(false), 5000);
      return;
    }
    setFinishing(true);
    setError(null);
    try {
      const result = await apiPost<{ discarded: boolean }>(
        `/workouts/${current.workout.id}/finish`,
      );
      const groups = groupByExercise(current.sets);
      setFinished({
        exercises: groups.length,
        sets: current.sets.length,
        records: current.sets.filter((s) => s.records.length > 0).length,
        discarded: result.discarded,
      });
      setCurrent({ workout: null, sets: [] });
      setSelected(null);
    } catch {
      setError("Could not finish the workout.");
    } finally {
      setFinishing(false);
      setConfirmFinish(false);
    }
  }

  function logged(set: WorkoutSet) {
    setCurrent((c) => (c ? { ...c, sets: [...c.sets, set] } : c));
  }

  // Drop the set at once, then reload from the server: deleting can hand a record to a
  // later set, and only the server knows which.
  function deleted(setId: string) {
    setCurrent((c) => (c ? { ...c, sets: c.sets.filter((s) => s.id !== setId) } : c));
    apiGet<CurrentWorkout>("/workouts/current")
      .then(setCurrent)
      .catch(() => {});
  }

  const workout = current?.workout ?? null;
  const groups = groupByExercise(current?.sets ?? []);
  const ready = unit !== null;

  const notice = (
    <>
      {settingsFailed && (
        <p role="alert" className="alert mt-4">
          Could not load your settings.{" "}
          <button type="button" onClick={loadUnit} className="link -my-3 py-3">
            Retry
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="alert mt-4">
          {error}
        </p>
      )}
    </>
  );

  if (workout && ready && selected) {
    return (
      <ExercisePanel
        workoutId={workout.id}
        exercise={selected}
        unit={unit}
        sets={(current?.sets ?? []).filter((s) => s.exercise_id === selected.id)}
        onLogged={logged}
        onDeleted={deleted}
        onBack={() => setSelected(null)}
        notice={notice}
      />
    );
  }

  if (workout && ready && picking) {
    return (
      <ExercisePicker
        onPick={(ex) => {
          setPicking(false);
          setSelected(ex);
        }}
        onClose={() => setPicking(false)}
        notice={notice}
      />
    );
  }

  if (workout) {
    const started = startedLabel(workout.started_at);
    return (
      <Page
        title="Workout"
        eyebrow={`Started ${started}`}
        action={
          ready ? (
            <button
              type="button"
              onClick={finish}
              disabled={finishing}
              className={`btn-outline ${confirmFinish ? "is-armed" : ""}`}
            >
              {confirmFinish ? "Tap again to finish" : "Finish workout"}
            </button>
          ) : undefined
        }
      >
        {notice}
        {!ready && !settingsFailed && <p className="sec mt-4">Loading your settings…</p>}
        {ready && (
          <>
            <Section title="Exercises">
              <ul className="rows" aria-label="Exercises in this workout">
                {groups.map((g) => (
                  <li key={g.exercise.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(g.exercise)}
                      className="row-tap py-2"
                    >
                      <span className="min-w-0 font-medium break-words">{g.exercise.name}</span>
                      <span className="flex flex-none items-center gap-1.5">
                        <span className="sec num">
                          {plural(g.sets.length, "set")}
                          {bestWeight(g.sets) !== null &&
                            ` · best ${formatLifted(bestWeight(g.sets)!, unit)}`}
                        </span>
                        <ChevronRight
                          size={18}
                          strokeWidth={2}
                          className="text-muted"
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {groups.length === 0 && (
                <p className="sec mt-3">Nothing logged yet. Add your first exercise.</p>
              )}
            </Section>
            <button type="button" onClick={() => setPicking(true)} className="btn-primary mt-6">
              Add exercise
              <Plus size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          </>
        )}
      </Page>
    );
  }

  return (
    <Page title="Workout" eyebrow={today()}>
      {notice}
      {current && (
        <>
          {finished && (
            <p role="status" className="sec mt-4">
              {finished.discarded
                ? "Nothing was logged, so nothing was saved."
                : `Nice work. ${plural(finished.sets, "set")} across ${plural(finished.exercises, "exercise")}${
                    finished.records > 0 ? `, ${plural(finished.records, "new record")}` : ""
                  }, saved.`}
            </p>
          )}
          <button type="button" onClick={start} disabled={starting} className="btn-primary mt-6">
            Start a workout
            <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        </>
      )}
    </Page>
  );
}
