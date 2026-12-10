import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUp, ChevronRight } from "lucide-react";
import { ApiError, apiGet, apiPost } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import type { ExerciseHistory } from "../progress/types";
import { plural, relativeDay, type SquadSummary } from "../squads/types";
import { browserZone, statsPath, streakLine, weekRange, type WeekStats } from "../stats/types";
import { groupByExercise, startedLabel, type CurrentWorkout } from "../workout/types";
import Page from "../ui/Page";
import Section from "../ui/Section";

type Me = { display_name: string };

const today = () =>
  new Date().toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });

function greeting(name: string | null, now = new Date()): string {
  const hour = now.getHours();
  const part = hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening";
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}.` : `${part}.`;
}

// The small text links on the right of a section rule.
function Aside({ to, label, children }: { to: string; label: string; children: string }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="-my-3.5 inline-flex h-11 min-w-11 items-center justify-end gap-0.5 text-ink"
    >
      {children}
      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
    </Link>
  );
}

// Home for a signed in lifter: one clear thing to do, then what the log already knows.
function Dashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [current, setCurrent] = useState<CurrentWorkout | null>(null);
  const [stats, setStats] = useState<WeekStats | null>(null);
  const [lifts, setLifts] = useState<ExerciseHistory[] | null>(null);
  const [squads, setSquads] = useState<SquadSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    setFailed(false);
    const fail = () => {
      if (active) setFailed(true);
    };
    apiGet<Me>("/me")
      .then((data) => active && setMe(data))
      .catch(fail);
    apiGet<CurrentWorkout>("/workouts/current")
      .then((data) => active && setCurrent(data))
      .catch(fail);
    // An old device setup can report a zone name the API refuses ("EST5EDT"), and Retry would
    // only send it again. So a 400 is asked once more without a zone, and the API cuts the
    // week in the zone it already has for this lifter.
    const zone = browserZone();
    apiGet<WeekStats>(statsPath(zone))
      .catch((err: unknown) => {
        if (zone && err instanceof ApiError && err.status === 400) {
          return apiGet<WeekStats>(statsPath(undefined));
        }
        throw err;
      })
      .then((data) => active && setStats(data))
      .catch(fail);
    apiGet<{ exercises: ExerciseHistory[] }>("/progress")
      .then((data) => active && setLifts(data.exercises))
      .catch(fail);
    apiGet<{ squads: SquadSummary[] }>("/squads")
      .then((data) => active && setSquads(data.squads))
      .catch(fail);
    return () => {
      active = false;
    };
  }, [attempt]);

  // Starting from here saves a tap. Starting twice is harmless: the API hands back the
  // workout that is already open.
  async function start() {
    if (starting) return;
    setStarting(true);
    setStartError(false);
    try {
      await apiPost<CurrentWorkout>("/workouts");
      navigate("/workout");
    } catch {
      setStartError(true);
      setStarting(false);
    }
  }

  const open = current?.workout ?? null;
  const openSets = current?.sets ?? [];

  return (
    <Page title={greeting(me?.display_name ?? null)} eyebrow={today()}>
      {failed && (
        <p role="alert" className="alert mt-4">
          Could not load everything.{" "}
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="link -my-3 py-3"
          >
            Retry
          </button>
        </p>
      )}

      <div className="mt-6">
        {open ? (
          <>
            <Link to="/workout" className="btn-primary">
              Resume workout
              <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
            </Link>
            <p className="sec mt-2">
              Started <span className="num">{startedLabel(open.started_at)}</span>
              {openSets.length > 0 &&
                ` · ${plural(groupByExercise(openSets).length, "exercise")} · ${plural(openSets.length, "set")}`}
            </p>
          </>
        ) : (
          <button
            type="button"
            onClick={start}
            // not until we know there is no workout already open (or that we cannot tell)
            disabled={starting || (current === null && !failed)}
            className="btn-primary"
          >
            Start workout
            <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
          </button>
        )}
        {startError && (
          <p role="alert" className="alert mt-2">
            Could not start a workout. Try again.
          </p>
        )}
      </div>

      <Section
        title="This week"
        aside={stats?.week_start ? weekRange(stats.week_start, stats.week_end) : undefined}
      >
        {stats?.week_start && (
          <>
            <div className="mt-4 grid grid-cols-2 gap-6">
              <div>
                <p className="num-xl">{stats.sessions_this_week}</p>
                <p className="cap mt-1.5">
                  {stats.sessions_this_week === 1 ? "Session" : "Sessions"}
                </p>
              </div>
              <div>
                <p className="num-xl">{stats.streak_weeks}</p>
                <p className="cap mt-1.5">Week streak</p>
              </div>
            </div>
            <p className="sec mt-3">{streakLine(stats)}</p>
          </>
        )}
      </Section>

      <Section
        title="Recent lifts"
        aside={
          <Aside to="/progress" label="All lifts">
            All
          </Aside>
        }
      >
        {lifts && lifts.length === 0 && (
          <p className="sec mt-3">No lifts yet. Your first set starts the log.</p>
        )}
        {lifts && lifts.length > 0 && (
          <ul className="rows" aria-label="Recent lifts">
            {lifts.slice(0, 4).map((lift) => (
              <li key={lift.id}>
                <Link
                  to={`/progress?exercise=${encodeURIComponent(lift.id)}`}
                  className="row-tap py-2"
                >
                  <span className="min-w-0 font-medium break-words">{lift.name}</span>
                  <span className="sec flex-none">
                    <span className="num">{lift.sessions}</span>{" "}
                    {lift.sessions === 1 ? "session" : "sessions"} ·{" "}
                    {relativeDay(lift.last_performed_at)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="Squads"
        aside={
          <Aside to="/squads" label="All squads">
            All
          </Aside>
        }
      >
        {squads && squads.length === 0 && (
          <p className="sec mt-3">
            No squad yet.{" "}
            <Link to="/squads" className="link -my-3 inline-block py-3 text-ink">
              Create or join one
            </Link>
          </p>
        )}
        {squads && squads.length > 0 && (
          <ul className="rows" aria-label="Your squads">
            {squads.slice(0, 3).map((squad) => (
              <li key={squad.id}>
                <Link to={`/squads/${squad.id}`} className="row-tap">
                  <span className="min-w-0 truncate font-medium">{squad.name}</span>
                  <span className="sec flex flex-none items-center gap-1">
                    <span>
                      <span className="num">{squad.member_count}</span>{" "}
                      {squad.member_count === 1 ? "member" : "members"}
                    </span>
                    <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Logbook">
        <ul className="rows">
          <li>
            <Link to="/history" className="row-tap">
              <span className="font-medium">Workout history</span>
              <span className="sec flex flex-none items-center gap-1">
                Past sessions
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
              </span>
            </Link>
          </li>
          <li>
            <Link to="/exercises" className="row-tap">
              <span className="font-medium">Exercise library</span>
              <span className="sec flex flex-none items-center gap-1">
                Browse and search
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
              </span>
            </Link>
          </li>
        </ul>
      </Section>
    </Page>
  );
}

const sampleLast = ["160 lb × 5", "160 lb × 5", "165 lb × 5"];
const sampleToday = ["165 lb × 5", "170 lb × 5"];

// What the product does, shown rather than told: last session faded above today's sets,
// and the heavier set marked as a record.
function SampleLedger() {
  return (
    <div
      role="img"
      aria-label="Example: last session's squat sets sit faded above today's, and today's heavier set is marked as a personal record"
      className="mt-8"
    >
      <div className="sec-head">
        <span className="cap">Barbell squat</span>
        <span className="cap">Example</span>
      </div>
      <p className="cap mt-3">Last time</p>
      {sampleLast.map((line, i) => (
        <div
          key={i}
          className="flex min-h-9 items-center gap-3 border-b border-dashed border-rule text-muted"
        >
          <span className="num w-5 text-[13px]">{i + 1}</span>
          <span className="num text-[15px] font-medium">{line}</span>
        </div>
      ))}
      <p className="cap mt-3 text-ink">Today</p>
      {sampleToday.map((line, i) => (
        <div key={i} className="flex min-h-10 items-center gap-3 border-b border-rule">
          <span className="num w-5 text-[13px] text-muted">{i + 1}</span>
          <span className="num text-[15px] font-medium">{line}</span>
          {i === 1 && <span className="pr ml-auto">PR</span>}
        </div>
      ))}
      <p className="mt-3 flex items-center gap-2 text-sm font-semibold text-accent">
        <ArrowUp size={18} strokeWidth={2.25} aria-hidden="true" />
        New record: heaviest weight
      </p>
    </div>
  );
}

// Home for a visitor: say what it is, show it, and offer the two ways in.
function Landing() {
  return (
    <main className="flex flex-1 flex-col px-6 pt-12 pb-10">
      <p className="cap">Gym log</p>
      <h1 className="mt-1 text-[44px] leading-[48px] font-semibold tracking-[-0.03em]">Spotter</h1>
      <p className="mt-3 text-[17px] leading-6 text-ink-2">
        The gym log that remembers your last set and brings your friends.
      </p>

      <SampleLedger />

      <div className="mt-10 flex flex-col gap-3">
        <Link to="/signup" className="btn-primary">
          Create an account
          <ArrowRight size={20} strokeWidth={2} aria-hidden="true" />
        </Link>
        <Link to="/login" className="btn-outline w-full">
          Log in
        </Link>
      </div>
      <p className="sec mt-5">
        Or{" "}
        <Link to="/exercises" className="link -my-3 inline-block py-3 text-ink">
          browse the exercise library
        </Link>{" "}
        first.
      </p>
    </main>
  );
}

export default function Home() {
  const { session, loading } = useAuth();
  if (loading) return <p className="cap p-6">Loading…</p>;
  return session ? <Dashboard /> : <Landing />;
}
