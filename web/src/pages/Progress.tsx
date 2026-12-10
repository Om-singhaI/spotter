import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiGet } from "../lib/api";
import { formatLifted, formatWeight, type Unit } from "../lib/units";
import ProgressChart from "../progress/ProgressChart";
import type { ExerciseHistory, ProgressPoint } from "../progress/types";
import Page from "../ui/Page";

type Me = { weight_unit: Unit };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });

export default function ProgressPage() {
  const [unit, setUnit] = useState<Unit | null>(null);
  const [exercises, setExercises] = useState<ExerciseHistory[] | null>(null);
  const [points, setPoints] = useState<ProgressPoint[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // kept apart from error, which every exercise switch clears: without the unit nothing on
  // this screen can be shown, and that has to stay said
  const [settingsFailed, setSettingsFailed] = useState(false);
  // bumped by Retry, which asks for everything again
  const [attempt, setAttempt] = useState(0);
  // the link named a lift with nothing to chart, so another one is shown in its place
  const [missed, setMissed] = useState(false);
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("exercise");
  const selectedTab = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setSettingsFailed(false);
    setError(null);
    apiGet<Me>("/me")
      .then((me) => setUnit(me.weight_unit))
      .catch(() => setSettingsFailed(true));
    apiGet<{ exercises: ExerciseHistory[] }>("/progress")
      .then((data) => setExercises(data.exercises))
      .catch(() => setError("Could not load your history."));
  }, [attempt]);

  // Fall back to the most recently trained exercise when none is chosen, or when the
  // link names one with no loaded sets yet.
  useEffect(() => {
    if (!exercises || exercises.length === 0) return;
    if (!exercises.some((e) => e.id === selectedId)) {
      if (selectedId) setMissed(true);
      setParams({ exercise: exercises[0].id }, { replace: true });
    }
  }, [exercises, selectedId, setParams]);

  useEffect(() => {
    if (!selectedId) return;
    let active = true;
    setPoints(null);
    setError(null);
    apiGet<{ points: ProgressPoint[] }>(`/exercises/${encodeURIComponent(selectedId)}/progress`)
      .then((data) => active && setPoints(data.points))
      .catch(() => active && setError("Could not load that exercise."));
    return () => {
      active = false;
    };
  }, [selectedId, attempt]);

  useEffect(() => {
    // optional call: jsdom has no scrollIntoView
    selectedTab.current?.scrollIntoView?.({ inline: "nearest", block: "nearest" });
  }, [selectedId]);

  function choose(id: string) {
    setMissed(false);
    setParams({ exercise: id }, { replace: true });
  }

  // Left and right arrows move between exercises, as a tab list should.
  function onTabKey(e: KeyboardEvent<HTMLDivElement>) {
    if (!exercises || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
    const i = exercises.findIndex((x) => x.id === selectedId);
    const next =
      exercises[(i + (e.key === "ArrowRight" ? 1 : -1) + exercises.length) % exercises.length];
    choose(next.id);
    // focus moves with the selection, or the ring stays on a tab that is no longer chosen
    document.getElementById(`tab-${next.id}`)?.focus();
    e.preventDefault();
  }

  const selected = exercises?.find((e) => e.id === selectedId) ?? null;
  // The headline compares finished sessions; the open workout still shows on the chart.
  const finished = points?.filter((p) => !p.in_progress) ?? [];
  const first = finished[0];
  const last = finished.at(-1);
  const change =
    first && last && finished.length > 1 && first.best_e1rm_kg > 0
      ? Math.round(((last.best_e1rm_kg - first.best_e1rm_kg) / first.best_e1rm_kg) * 100)
      : null;

  // The latest finished estimate is the one figure this screen is about: "172.5 lb" is split
  // so the number can be set large and the unit small beside it.
  const [headline, headlineUnit] =
    last && unit ? formatWeight(last.best_e1rm_kg, unit).split(" ") : [];

  const retry = (
    <button type="button" onClick={() => setAttempt((n) => n + 1)} className="link -my-3 py-3">
      Retry
    </button>
  );

  return (
    <Page title="Progress" eyebrow="Your lifts">
      {settingsFailed && (
        <p role="alert" className="alert mt-4">
          Could not load your settings. {retry}
        </p>
      )}
      {error && (
        <p role="alert" className="alert mt-4">
          {error} {retry}
        </p>
      )}
      {missed && selected && (
        <p role="status" className="sec mt-4">
          Nothing to chart for that lift yet. Showing {selected.name}.
        </p>
      )}

      {exercises && exercises.length === 0 && (
        <p className="sec mt-4">
          Nothing here yet.{" "}
          <Link to="/workout" className="link py-3">
            Log a workout
          </Link>{" "}
          and come back.
        </p>
      )}

      {exercises && exercises.length > 0 && (
        <div
          className="-mx-6 mt-4 flex gap-2 overflow-x-auto px-6 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Exercises"
          onKeyDown={onTabKey}
        >
          {exercises.map((e) => (
            <button
              key={e.id}
              ref={e.id === selectedId ? selectedTab : null}
              type="button"
              role="tab"
              id={`tab-${e.id}`}
              aria-selected={e.id === selectedId}
              aria-controls="progress-panel"
              tabIndex={e.id === selectedId ? 0 : -1}
              onClick={() => choose(e.id)}
              className="chip"
            >
              {e.name}
            </button>
          ))}
        </div>
      )}

      {exercises && exercises.length > 0 && !(unit && points) && !error && !settingsFailed && (
        <p className="cap mt-6">Loading…</p>
      )}

      {selected && unit && points && (
        <section id="progress-panel" role="tabpanel" aria-labelledby={`tab-${selected.id}`}>
          <div className="mt-6">
            {headline && (
              <>
                <p>
                  <span className="num-xl">{headline}</span>{" "}
                  <span className="num text-sm text-muted">{headlineUnit}</span>
                </p>
                <p className="cap mt-1.5">Est. one rep max</p>
              </>
            )}
            <p className={`sec ${headline ? "mt-3" : ""}`}>
              <span className="num">{points.length}</span>{" "}
              {points.length === 1 ? "session" : "sessions"}
              {change !== null && (
                <span className={`ml-2 font-medium ${change > 0 ? "text-good" : "text-ink-2"}`}>
                  <span className="num">
                    {change > 0 ? "+" : ""}
                    {change}%
                  </span>{" "}
                  since the first
                </span>
              )}
            </p>
          </div>
          {points.length > 1 ? (
            <div className="mt-4">
              <ProgressChart points={points} unit={unit} />
            </div>
          ) : (
            <p className="sec mt-4">One session so far. The chart starts with the second.</p>
          )}
          {/* a very wide row (quarter kilos on a small phone) scrolls here, not the page */}
          <div className="-mx-6 mt-6 overflow-x-auto px-6">
            <table className="w-full text-sm leading-5">
              <thead>
                <tr className="border-b border-ink">
                  <th className="cap py-1.5 pr-2 text-left whitespace-nowrap">Session</th>
                  <th className="cap py-1.5 pr-2 text-left whitespace-nowrap">Top set</th>
                  <th className="cap py-1.5 pr-2 text-left whitespace-nowrap">Est. 1RM</th>
                  <th className="cap py-1.5 text-right whitespace-nowrap">Volume</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.workout_id} className="border-b border-rule">
                    <td className="py-2.5 pr-2 align-baseline">
                      <span className="whitespace-nowrap">{longDate(p.started_at)}</span>
                      {p.in_progress && <span className="tag ml-2">in progress</span>}
                    </td>
                    <td className="num py-2.5 pr-2 align-baseline text-[13px] whitespace-nowrap">
                      {formatLifted(p.top_weight_kg, unit)}
                    </td>
                    <td className="num py-2.5 pr-2 align-baseline text-[13px] whitespace-nowrap">
                      {formatWeight(p.best_e1rm_kg, unit)}
                    </td>
                    <td className="py-2.5 text-right align-baseline whitespace-nowrap">
                      <span className="num block text-[13px] text-ink-2">
                        {formatWeight(p.volume_kg, unit)}
                      </span>
                      <span className="block text-xs leading-4 text-muted">
                        {plural(p.sets, "set")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </Page>
  );
}
