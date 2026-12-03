import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ApiError, apiGet, apiPost } from "../lib/api";
import { plural, type SquadSummary } from "../squads/types";

type LoadState = "loading" | "ready" | "error";

const pill = "min-h-11 rounded-full px-6 py-3 font-semibold disabled:opacity-60";
const field =
  "min-h-11 w-full rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-zinc-100 outline-none focus:border-zinc-400";

export default function SquadsPage() {
  const [squads, setSquads] = useState<SquadSummary[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const navigate = useNavigate();
  const location = useLocation();
  // One shot: read once, then cleared from history so Back or a reload stays quiet.
  const [notice] = useState((location.state as { notice?: string } | null)?.notice ?? null);
  useEffect(() => {
    if (notice) navigate(location.pathname, { replace: true, state: null });
  }, [notice, navigate, location.pathname]);

  const load = useCallback(() => {
    setState("loading");
    apiGet<{ squads: SquadSummary[] }>("/squads")
      .then((data) => {
        setSquads(data.squads);
        setState("ready");
      })
      .catch(() => setState("error"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (creating || !trimmed) return;
    setCreating(true);
    setCreateError(null);
    try {
      const { squad } = await apiPost<{ squad: { id: string } }>("/squads", { name: trimmed });
      navigate(`/squads/${squad.id}`, {
        state: { notice: "Squad created. Share the code so friends can join." },
      });
    } catch {
      setCreateError("Could not create the squad.");
    } finally {
      setCreating(false);
    }
  }

  async function join(e: FormEvent) {
    e.preventDefault();
    if (joining || code.length !== 6) return;
    setJoining(true);
    setJoinError(null);
    try {
      const result = await apiPost<{ squad: { id: string }; joined: boolean }>("/squads/join", {
        code,
      });
      navigate(`/squads/${result.squad.id}`, {
        state: { notice: result.joined ? "You're in." : "You're already in this squad." },
      });
    } catch (err) {
      const status = err instanceof ApiError ? err.status : 0;
      setJoinError(
        status === 404
          ? "No squad has that code. Check it and try again."
          : status === 400
            ? "Codes are 6 letters and numbers."
            : status === 429
              ? "Too many wrong codes. Wait a few minutes and try again."
              : "Could not join.",
      );
    } finally {
      setJoining(false);
    }
  }

  const empty = state === "ready" && squads.length === 0;
  const status =
    state === "loading"
      ? "Loading…"
      : [notice, empty ? "No squads yet. Create one or join with a code." : null]
          .filter(Boolean)
          .join(" ");

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-zinc-950 p-4 text-zinc-100">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-black tracking-tight">Squads</h1>
        <Link to="/" className="text-sm text-zinc-400">
          Home
        </Link>
      </header>

      <p role="status" className="mb-3 min-h-5 text-sm text-zinc-400">
        {status}
      </p>

      {state === "error" && (
        <p role="alert" className="mb-3 text-red-400">
          Could not load your squads.{" "}
          <button type="button" onClick={load} className="underline">
            Retry
          </button>
        </p>
      )}

      {squads.length > 0 && (
        <ul className="mb-6 flex flex-col gap-2" aria-label="Your squads">
          {squads.map((s) => (
            <li key={s.id}>
              <Link
                to={`/squads/${s.id}`}
                className="flex min-h-11 items-center justify-between gap-3 rounded-xl bg-zinc-900 p-3"
              >
                <span className="min-w-0 truncate font-semibold">{s.name}</span>
                <span className="shrink-0 text-sm text-zinc-400">
                  {plural(s.member_count, "member")}
                  {s.is_owner && (
                    <span className="ml-2 rounded-full bg-zinc-800 px-2 py-0.5 text-xs text-zinc-300">
                      owner
                    </span>
                  )}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <section className="mb-6 rounded-2xl bg-zinc-900 p-4">
        <h2 className="mb-2 text-lg font-bold">Create a squad</h2>
        <form onSubmit={create} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            Squad name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoCapitalize="words"
              placeholder="Tuesday crew"
              className={field}
            />
          </label>
          {createError && (
            <p role="alert" className="text-sm text-red-400">
              {createError}
            </p>
          )}
          <button
            type="submit"
            disabled={creating || name.trim().length === 0}
            className={`${pill} self-start bg-red-600`}
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl bg-zinc-900 p-4">
        <h2 className="mb-2 text-lg font-bold">Join with a code</h2>
        <form onSubmit={join} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm text-zinc-400">
            Join code
            <input
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value
                    .toUpperCase()
                    .replace(/[^A-Z0-9]/g, "")
                    .slice(0, 6),
                )
              }
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              inputMode="text"
              placeholder="ABC234"
              className={`${field} text-center font-mono text-lg tracking-widest`}
            />
          </label>
          {joinError && (
            <p role="alert" className="text-sm text-red-400">
              {joinError}
            </p>
          )}
          <button
            type="submit"
            disabled={joining || code.length !== 6}
            className={`${pill} self-start border border-zinc-600`}
          >
            {joining ? "Joining…" : "Join"}
          </button>
        </form>
      </section>
    </main>
  );
}
