import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Check } from "lucide-react";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { defaultPlateSettings } from "../lib/plateSettings";
import { formatLifted, formatWeight, liftedFromKg, type Unit } from "../lib/units";
import Page from "../ui/Page";
import Stepper from "../ui/Stepper";
import BarbellPreview from "./BarbellPreview";
import { recordLabels, usesBarbell, type Best, type ExercisePick, type WorkoutSet } from "./types";

type Props = {
  workoutId: string;
  exercise: ExercisePick;
  unit: Unit;
  sets: WorkoutSet[];
  onLogged: (set: WorkoutSet) => void;
  onDeleted: (setId: string) => void;
  onBack: () => void;
  // the workout page's own error line, shown under the title
  notice?: ReactNode;
};

// One line of the ledger: the set number, what was lifted, then its marks on the right.
const rowGrid = "grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-2";
// The API takes no weight above this, in either unit. Saying so on the field lets the
// browser explain it, where a refused request could only say the set was not saved.
const MAX_WEIGHT = 2000;
// an inline button inside a sentence, with a 44 px target that does not stretch the line
const inlineLink = "link -my-3 inline-flex min-h-11 items-center px-1.5";

function SetIndex({ n }: { n: number }) {
  return <span className="num text-[13px] leading-5 text-muted">{n}</span>;
}

function SetText({ set, unit }: { set: WorkoutSet; unit: Unit }) {
  return (
    <span className="num text-base leading-5 font-medium">
      {formatLifted(set.weight_kg, unit)} × {set.reps}
    </span>
  );
}

function SetMarks({ set, faded }: { set: WorkoutSet; faded?: boolean }) {
  return (
    <>
      {set.is_warmup && <span className="tag">warmup</span>}
      {set.records.length > 0 && (
        <span title={recordLabels(set.records)} className={`pr ${faded ? "is-past" : ""}`}>
          PR<span className="sr-only">: {recordLabels(set.records)}</span>
        </span>
      )}
    </>
  );
}

export default function ExercisePanel({
  workoutId,
  exercise,
  unit,
  sets,
  onLogged,
  onDeleted,
  onBack,
  notice,
}: Props) {
  const [ghost, setGhost] = useState<WorkoutSet[] | "error" | null>(null);
  const [best, setBest] = useState<Best | null | "error" | undefined>(undefined);
  const bestRequest = useRef(0);
  const [weight, setWeight] = useState("");
  const [reps, setReps] = useState("");
  const [warmup, setWarmup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadGhost = useCallback(() => {
    let active = true;
    setGhost(null);
    apiGet<{ sets: WorkoutSet[] }>(
      `/exercises/${encodeURIComponent(exercise.id)}/ghost?workout=${workoutId}`,
    )
      .then((data) => active && setGhost(data.sets))
      .catch(() => active && setGhost("error"));
    return () => {
      active = false;
    };
  }, [exercise.id, workoutId]);

  // Only the newest request may update the best line, so a slow response from before a
  // delete cannot overwrite the recomputed value.
  const loadBest = useCallback(() => {
    const id = ++bestRequest.current;
    apiGet<{ best: Best | null }>(`/exercises/${encodeURIComponent(exercise.id)}/best`)
      .then((data) => id === bestRequest.current && setBest(data.best))
      .catch(() => id === bestRequest.current && setBest("error"));
    return () => {
      bestRequest.current++;
    };
  }, [exercise.id]);

  useEffect(loadGhost, [loadGhost]);
  useEffect(loadBest, [loadBest]);

  // Prefill from the last set logged today, otherwise from last session's first set.
  // Only fills empty inputs, so it never replaces something the user typed. The weight is
  // the exact one that was logged, not the rounded display value, so logging it again
  // stores the same lift.
  useEffect(() => {
    const source = sets.at(-1) ?? (Array.isArray(ghost) ? ghost[0] : undefined);
    if (source && weight === "" && reps === "") {
      setWeight(String(liftedFromKg(source.weight_kg, unit)));
      setReps(String(source.reps));
    }
    // only when a new source appears
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sets.length, ghost]);

  async function logSet(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setCelebrate(null);
    try {
      const { set } = await apiPost<{ set: WorkoutSet }>(`/workouts/${workoutId}/sets`, {
        exercise_id: exercise.id,
        weight: Number(weight),
        unit,
        reps: Number(reps),
        is_warmup: warmup,
      });
      onLogged(set);
      setWarmup(false);
      if (set.records.length > 0) {
        setCelebrate(recordLabels(set.records));
        loadBest();
      }
    } catch {
      setError("Could not save that set.");
    } finally {
      setBusy(false);
    }
  }

  // Removing takes two taps so a mis-tap on the gym floor does not lose a set.
  async function remove(set: WorkoutSet) {
    if (removing) return;
    if (confirming !== set.id) {
      setConfirming(set.id);
      setTimeout(() => setConfirming((c) => (c === set.id ? null : c)), 4000);
      return;
    }
    setRemoving(set.id);
    setError(null);
    try {
      await apiDelete(`/sets/${set.id}`);
      onDeleted(set.id);
      setCelebrate(null);
      loadBest();
    } catch {
      setError("Could not remove that set.");
    } finally {
      setRemoving(null);
      setConfirming(null);
    }
  }

  // a 45 lb bar with pound plates or a 20 kg bar with kilogram plates, by the lifter's unit
  const plateSettings = usesBarbell(exercise) ? defaultPlateSettings(unit) : null;

  const todayBest = sets
    .filter((s) => !s.is_warmup && s.weight_kg > 0)
    .reduce((m, s) => Math.max(m, s.e1rm_kg), 0);

  const ghostDay =
    Array.isArray(ghost) && ghost.length > 0
      ? new Date(ghost[0].performed_at).toLocaleDateString([], {
          weekday: "short",
          month: "short",
          day: "numeric",
        })
      : null;
  const ghostNote = "sec border-b border-dashed border-rule py-2.5";

  return (
    <Page
      title={exercise.name}
      eyebrow="Exercise"
      back={{ label: "Workout", onClick: onBack }}
      action={
        <Link to={`/progress?exercise=${encodeURIComponent(exercise.id)}`} className="btn-outline">
          Chart
        </Link>
      }
    >
      {notice}

      <p className="sec mt-2 min-h-5">
        <span className="sr-only">Estimated one rep max: </span>
        {best === undefined ? (
          "\u00a0"
        ) : best === "error" ? (
          <>
            Could not load your best.{" "}
            <button type="button" onClick={loadBest} className={inlineLink}>
              Retry
            </button>
          </>
        ) : best === null ? (
          "No estimated one rep max yet."
        ) : (
          `Best est. 1RM ${formatWeight(best.best_e1rm_kg, unit)} (${formatLifted(best.best_set.weight_kg, unit)} × ${best.best_set.reps})`
        )}
        {todayBest > 0 && (
          <span className="ml-2 text-ink">· today {formatWeight(todayBest, unit)}</span>
        )}
      </p>

      <div className="mt-5 border-t border-ink">
        <h2 className="cap pt-2.5 pb-0.5">Last time{ghostDay && ` · ${ghostDay}`}</h2>
        {ghost === null ? (
          <p role="status" className={ghostNote}>
            Loading…
          </p>
        ) : ghost === "error" ? (
          <p role="status" className={ghostNote}>
            Could not load last session.{" "}
            <button type="button" onClick={loadGhost} className={inlineLink}>
              Retry
            </button>
          </p>
        ) : ghost.length === 0 ? (
          <p role="status" className={ghostNote}>
            First time doing this. Set the bar.
          </p>
        ) : (
          <ol aria-label="Last session">
            {ghost.map((s, i) => (
              <li
                key={s.id}
                className={`${rowGrid} min-h-10 border-b border-dashed border-rule text-muted`}
              >
                <SetIndex n={i + 1} />
                <SetText set={s} unit={unit} />
                <span className="flex items-center gap-2">
                  <SetMarks set={s} faded />
                </span>
              </li>
            ))}
          </ol>
        )}

        <h2 className="cap mt-1 pt-2.5 pb-0.5 text-ink">Today</h2>
        <ol aria-label="Today">
          {sets.map((s, i) => (
            <li key={s.id} className={`${rowGrid} min-h-11 border-b border-rule text-ink`}>
              <SetIndex n={i + 1} />
              <SetText set={s} unit={unit} />
              <span className="flex items-center gap-2">
                <SetMarks set={s} />
                <button
                  type="button"
                  onClick={() => remove(s)}
                  disabled={removing === s.id}
                  aria-label={
                    confirming === s.id ? `Confirm removing set ${i + 1}` : `Remove set ${i + 1}`
                  }
                  className={`btn-quiet -mr-2.5 ml-0 ${confirming === s.id ? "is-armed" : ""}`}
                >
                  {confirming === s.id ? "sure?" : "remove"}
                </button>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <p
        role="status"
        aria-live="polite"
        className={
          celebrate
            ? "mt-3 flex min-h-11 items-center gap-2 text-sm leading-5 font-semibold text-accent"
            : "sr-only"
        }
      >
        {celebrate && (
          <ArrowUp size={18} strokeWidth={2.25} className="flex-none" aria-hidden="true" />
        )}
        {celebrate ? `New record: ${celebrate}` : ""}
      </p>

      <form onSubmit={logSet}>
        {/* side by side from 352 px; narrower than that a weight like 137.5 would drop under
            16 px. A longer one, such as 220.462, is left to run smaller. */}
        <div className="mt-3 grid grid-cols-1 gap-4 min-[352px]:grid-cols-2">
          <Stepper
            label={`Weight (${unit})`}
            step={unit === "lb" ? 5 : 2.5}
            stepLabel={unit === "lb" ? "5 lb" : "2.5 kg"}
            inputMode="decimal"
            inputStep="any"
            min={0}
            max={MAX_WEIGHT}
            value={weight}
            onChange={setWeight}
          />
          <Stepper
            label="Reps"
            step={1}
            stepLabel="1 rep"
            inputMode="numeric"
            inputStep="1"
            min={1}
            max={1000}
            value={reps}
            onChange={setReps}
          />
        </div>
        {plateSettings && (
          <BarbellPreview weightInput={weight} unit={unit} settings={plateSettings} />
        )}
        <label className="sec mt-2 flex min-h-11 items-center gap-2.5">
          <input
            type="checkbox"
            checked={warmup}
            onChange={(e) => setWarmup(e.target.checked)}
            className="size-[18px] flex-none accent-ink"
          />
          warmup set
        </label>
        <button type="submit" disabled={busy} className="btn-primary mt-2">
          Log set
          <Check size={20} strokeWidth={2} aria-hidden="true" />
        </button>
      </form>
      {error && (
        <p role="alert" className="alert mt-3">
          {error}
        </p>
      )}
    </Page>
  );
}
