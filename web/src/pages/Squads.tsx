import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { ApiError, apiGet, apiPost } from "../lib/api";
import { plural, type SquadSummary } from "../squads/types";
import Page from "../ui/Page";
import Section from "../ui/Section";

type LoadState = "loading" | "ready" | "error";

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
    <Page title="Squads" eyebrow="Train together">
      <p role="status" className="sec mt-3 min-h-5">
        {status}
      </p>

      {state === "error" && (
        <p role="alert" className="alert mt-3">
          Could not load your squads.{" "}
          <button type="button" onClick={load} className="link -my-3 py-3">
            Retry
          </button>
        </p>
      )}

      {squads.length > 0 && (
        <Section title="Your squads">
          <ul className="rows" aria-label="Your squads">
            {squads.map((s) => (
              <li key={s.id}>
                <Link to={`/squads/${s.id}`} className="row-tap">
                  <span className="min-w-0 truncate font-medium">{s.name}</span>
                  <span className="flex flex-none items-center gap-2">
                    <span className="sec">{plural(s.member_count, "member")}</span>
                    {s.is_owner && <span className="tag">owner</span>}
                    <ChevronRight size={18} className="text-muted" aria-hidden="true" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Create a squad">
        <form onSubmit={create} className="mt-4">
          <label className="cap block">
            Squad name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={60}
              autoCapitalize="words"
              placeholder="Tuesday crew"
              className="field"
            />
          </label>
          {createError && (
            <p role="alert" className="alert mt-2">
              {createError}
            </p>
          )}
          <button
            type="submit"
            disabled={creating || name.trim().length === 0}
            className="btn-outline mt-4 w-full"
          >
            {creating ? "Creating…" : "Create"}
          </button>
        </form>
      </Section>

      <Section title="Join with a code">
        <form onSubmit={join} className="mt-4">
          <label className="cap block">
            Join code
            <input
              value={code}
              onChange={(e) =>
                setCode(
                  e.target.value
                    // full width letters and digits, as a Japanese or Chinese keyboard types
                    // them, fold to plain ones here just as the API folds them
                    .normalize("NFKC")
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
              className="field num font-mono text-xl tracking-[0.14em] uppercase"
            />
          </label>
          {joinError && (
            <p role="alert" className="alert mt-2">
              {joinError}
            </p>
          )}
          <button
            type="submit"
            disabled={joining || code.length !== 6}
            className="btn-outline mt-4 w-full"
          >
            {joining ? "Joining…" : "Join"}
          </button>
        </form>
      </Section>
    </Page>
  );
}
