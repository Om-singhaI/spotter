import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet } from "../lib/api";
import { formatWeight, type Unit } from "../lib/units";
import Page from "../ui/Page";
import Section from "../ui/Section";
import { rowGrid, SetIndex, SetMarks, SetText } from "../workout/SetLine";
import { groupByExercise, type Workout, type WorkoutSet } from "../workout/types";

type HistoryEntry = Workout & {
  exercise_count: number;
  set_count: number;
  record_count: number;
  volume_kg: number;
};
type HistoryPage = { workouts: HistoryEntry[]; has_more: boolean };
type WorkoutDetail = { workout: Workout; sets: WorkoutSet[] };

const PAGE_SIZE = 20;
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

// "Mon, Oct 19", with the year once the workout is from another one, so last December
// never reads as this one.
function dayLabel(iso: string, now: Date = new Date()): string {
  const day = new Date(iso);
  return day.toLocaleDateString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(day.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

// The start time tells two workouts on the same day apart.
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export default function HistoryPage() {
  const [unit, setUnit] = useState<Unit | null>(null);
  const [workouts, setWorkouts] = useState<HistoryEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  // Keep the server offset separate from the deduplicated list length.
  const [nextOffset, setNextOffset] = useState(0);
  const [paginationError, setPaginationError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // bumped by Retry, which asks for the first page again
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, WorkoutDetail>>({});
  const [loadingDetail, setLoadingDetail] = useState<string | null>(null);
  // Kept per workout, so a slow request failing late cannot wipe another row's error.
  const [detailErrors, setDetailErrors] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiGet<{ weight_unit: Unit }>("/me"),
      apiGet<HistoryPage>(`/workouts/history?limit=${PAGE_SIZE}&offset=0`),
    ])
      .then(([me, page]) => {
        if (!active) return;
        setUnit(me.weight_unit);
        setWorkouts(page.workouts);
        setNextOffset(page.workouts.length);
        setHasMore(page.has_more);
      })
      .catch(() => {
        if (active) setError("Could not load workout history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  async function loadMore() {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    setPaginationError(null);
    try {
      const page = await apiGet<HistoryPage>(
        `/workouts/history?limit=${PAGE_SIZE}&offset=${nextOffset}`,
      );
      setWorkouts((previous) => {
        const seen = new Set(previous.map((entry) => entry.id));
        return [...previous, ...page.workouts.filter((entry) => !seen.has(entry.id))];
      });
      setNextOffset((offset) => offset + page.workouts.length);
      setHasMore(page.has_more);
    } catch {
      setPaginationError("Could not load more workouts.");
    } finally {
      setLoadingMore(false);
    }
  }

  const markDetailError = (id: string, failed: boolean) =>
    setDetailErrors((previous) => ({ ...previous, [id]: failed }));

  async function fetchDetail(id: string) {
    markDetailError(id, false);
    setLoadingDetail(id);
    try {
      const detail = await apiGet<WorkoutDetail>(`/workouts/${id}`);
      setDetails((previous) => ({ ...previous, [id]: detail }));
    } catch {
      markDetailError(id, true);
    } finally {
      setLoadingDetail((current) => (current === id ? null : current));
    }
  }

  async function toggleDetail(id: string) {
    if (openId === id) {
      setOpenId(null);
      return;
    }
    setOpenId(id);
    if (!details[id]) await fetchDetail(id);
  }

  return (
    <Page title="History" eyebrow="Your workouts">
      {loading && (
        <p role="status" className="cap mt-6">
          Loading…
        </p>
      )}
      {error && (
        <p role="alert" className="alert mt-4">
          {error}{" "}
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="link -my-3 py-3"
          >
            Retry
          </button>
        </p>
      )}

      {!loading && !error && workouts.length === 0 && (
        <p className="sec mt-4">
          No completed workouts yet.{" "}
          <Link to="/workout" className="link py-3 text-ink">
            Log a workout
          </Link>
        </p>
      )}

      {!loading && !error && unit && workouts.length > 0 && (
        <Section title="Session" aside="Volume">
          <ul aria-label="Completed workouts">
            {workouts.map((entry) => {
              const expanded = openId === entry.id;
              const detail = details[entry.id];
              return (
                <li key={entry.id} className="border-b border-rule">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-controls={`history-${entry.id}`}
                    onClick={() => void toggleDetail(entry.id)}
                    className="row-tap flex-col items-stretch gap-0.5 py-2.5"
                  >
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">
                        {dayLabel(entry.started_at)}{" "}
                        <span className="sec num whitespace-nowrap">
                          {timeLabel(entry.started_at)}
                        </span>
                      </span>
                      <span className="num flex-none text-[15px] leading-5">
                        {formatWeight(entry.volume_kg, unit)}
                      </span>
                    </span>
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="sec">
                        {plural(entry.exercise_count, "exercise")} ·{" "}
                        {plural(entry.set_count, "set")}
                        {entry.record_count > 0 ? ` · ${plural(entry.record_count, "record")}` : ""}
                      </span>
                      <span className="link flex-none text-sm leading-5 text-ink-2">
                        {expanded ? "Hide" : "View"}
                      </span>
                    </span>
                  </button>

                  {expanded && (
                    <div id={`history-${entry.id}`} className="pb-4">
                      {loadingDetail === entry.id && (
                        <p role="status" className="cap py-2">
                          Loading…
                        </p>
                      )}
                      {detailErrors[entry.id] && !detail && (
                        <p role="alert" className="alert py-2">
                          Could not load workout details.{" "}
                          <button
                            type="button"
                            onClick={() => void fetchDetail(entry.id)}
                            className="link -my-3 py-3"
                          >
                            Retry
                          </button>
                        </p>
                      )}
                      {detail &&
                        groupByExercise(detail.sets).map(({ exercise, sets }) => (
                          <section key={exercise.id}>
                            <h3 className="cap pt-2.5 pb-0.5 text-ink">{exercise.name}</h3>
                            <ol aria-label={`${exercise.name} sets`}>
                              {sets.map((set, index) => (
                                <li
                                  key={set.id}
                                  className={`${rowGrid} min-h-10 border-b border-dashed border-rule last:border-b-0`}
                                >
                                  <SetIndex n={index + 1} />
                                  <SetText set={set} unit={unit} />
                                  <span className="flex items-center gap-2">
                                    <SetMarks set={set} />
                                  </span>
                                </li>
                              ))}
                            </ol>
                          </section>
                        ))}
                      {detail && detail.sets.length === 0 && (
                        <p className="sec py-2">No sets recorded.</p>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          {hasMore && (
            <div className="mt-4">
              {paginationError && (
                <p role="alert" className="alert mb-2">
                  {paginationError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="btn-outline w-full"
              >
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          )}
        </Section>
      )}
    </Page>
  );
}
