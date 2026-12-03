import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ApiError, apiDelete, apiGet } from "../lib/api";
import { plural, relativeDay, type SquadDetail } from "../squads/types";

type LoadState = "loading" | "ready" | "missing" | "error";

export default function SquadPage() {
  const { id } = useParams();
  const [detail, setDetail] = useState<SquadDetail | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [copied, setCopied] = useState<"idle" | "copied" | "failed">("idle");
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  // One shot: the notice is read into state, then cleared from history so Back or a
  // reload does not announce it again.
  const [notice] = useState((location.state as { notice?: string } | null)?.notice ?? null);
  useEffect(() => {
    if (notice) navigate(location.pathname, { replace: true, state: null });
  }, [notice, navigate, location.pathname]);

  // Every load is cancellable, so switching squads (Back then Forward) can never show one
  // squad's page under another's URL.
  const [reload, setReload] = useState(0);
  const load = useCallback(() => setReload((n) => n + 1), []);
  useEffect(() => {
    let active = true;
    setDetail(null);
    setState("loading");
    apiGet<SquadDetail>(`/squads/${id}`)
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setState("ready");
      })
      .catch((err: unknown) => {
        if (!active) return;
        // 400 is a malformed id typed into the address bar: not a squad of yours either
        const gone = err instanceof ApiError && (err.status === 404 || err.status === 400);
        setState(gone ? "missing" : "error");
      });
    return () => {
      active = false;
    };
  }, [id, reload]);

  async function copyCode() {
    const code = detail?.squad.join_code;
    if (!code) return;
    try {
      if (!navigator.clipboard) throw new Error("no clipboard");
      await navigator.clipboard.writeText(code);
      setCopied("copied");
    } catch {
      setCopied("failed");
    }
    setTimeout(() => setCopied("idle"), 2000);
  }

  // Leaving is a two step tap: there is no undo, and the last member out deletes the squad.
  async function leave() {
    if (!detail || leaving) return;
    if (!confirmLeave) {
      setConfirmLeave(true);
      setTimeout(() => setConfirmLeave(false), 5000);
      return;
    }
    setLeaving(true);
    setLeaveError(false);
    try {
      await apiDelete(`/squads/${detail.squad.id}/members/me`);
      navigate("/squads", { state: { notice: `You left ${detail.squad.name}.` } });
    } catch (err) {
      // already out (left from another tab): that is the outcome we wanted
      if (err instanceof ApiError && err.status === 404) {
        navigate("/squads", { state: { notice: `You left ${detail.squad.name}.` } });
        return;
      }
      setLeaveError(true);
      setLeaving(false);
      setConfirmLeave(false);
    }
  }

  const squad = detail?.squad ?? null;
  const members = detail?.members ?? [];
  const alone = members.length === 1;

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-zinc-950 p-4 text-zinc-100">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-2xl font-black tracking-tight">
          {squad?.name ?? "Squad"}
        </h1>
        <Link to="/squads" className="shrink-0 text-sm text-zinc-400">
          Squads
        </Link>
      </header>

      {notice && state === "ready" && (
        <p role="status" className="mb-3 text-sm text-zinc-300">
          {notice}
        </p>
      )}

      {state === "loading" && <p className="text-zinc-500">Loading…</p>}

      {state === "missing" && (
        <p role="alert" className="text-zinc-300">
          You are not in this squad.{" "}
          <Link to="/squads" className="underline">
            Back to your squads
          </Link>
        </p>
      )}

      {state === "error" && (
        <p role="alert" className="text-red-400">
          Could not load this squad.{" "}
          <button type="button" onClick={load} className="underline">
            Retry
          </button>
        </p>
      )}

      {squad && state === "ready" && (
        <>
          <section className="mb-6 rounded-2xl bg-zinc-900 p-4">
            <h2 className="text-sm font-semibold text-zinc-400">Join code</h2>
            <p className="my-2 font-mono text-3xl font-black tracking-[0.3em]">
              <span className="select-all" aria-hidden="true">
                {squad.join_code}
              </span>
              <span className="sr-only">{squad.join_code.split("").join(" ")}</span>
            </p>
            <p className="mb-3 text-sm text-zinc-500">Anyone with this code can join.</p>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={copyCode}
                className="min-h-11 rounded-full border border-zinc-600 px-5 py-2 text-sm font-semibold"
              >
                Copy code
              </button>
              <span className="text-sm text-zinc-400" aria-live="polite">
                {copied === "copied"
                  ? "Copied"
                  : copied === "failed"
                    ? "Select the code to copy it"
                    : ""}
              </span>
            </div>
          </section>

          <section className="mb-6">
            <div className="mb-2 flex items-baseline justify-between">
              <h2 className="text-lg font-bold">Members</h2>
              <span className="text-xs text-zinc-500">last 7 days</span>
            </div>
            <ul className="flex flex-col gap-2" aria-label="Members">
              {members.map((m) => (
                <li
                  key={m.user_id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-zinc-900 p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold">
                      {m.display_name}
                      {m.is_me && (
                        <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-normal text-zinc-300">
                          you
                        </span>
                      )}
                      {m.is_owner && (
                        <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-normal text-zinc-300">
                          owner
                        </span>
                      )}
                    </p>
                    <p className="text-sm text-zinc-400">
                      {m.workouts_7d > 0 || m.records_7d > 0
                        ? [
                            m.workouts_7d > 0 ? plural(m.workouts_7d, "workout") : null,
                            m.records_7d > 0 ? plural(m.records_7d, "PR") : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")
                        : m.last_workout_at
                          ? "Nothing this week"
                          : "No workouts yet"}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm text-zinc-500">
                    {m.last_workout_at ? relativeDay(m.last_workout_at) : ""}
                  </span>
                </li>
              ))}
            </ul>
            {alone && (
              <p className="mt-3 text-sm text-zinc-500">Just you so far. Share the code.</p>
            )}
          </section>

          {leaveError && (
            <p role="alert" className="mb-3 text-red-400">
              Could not leave the squad.
            </p>
          )}
          <button
            type="button"
            onClick={leave}
            disabled={leaving}
            className={`min-h-11 w-full rounded-full border px-6 py-3 font-semibold disabled:opacity-60 ${
              confirmLeave ? "border-red-500 text-red-400" : "border-zinc-700"
            }`}
          >
            {confirmLeave
              ? alone
                ? "Tap again to leave and delete the squad"
                : "Tap again to leave"
              : "Leave squad"}
          </button>
        </>
      )}
    </main>
  );
}
