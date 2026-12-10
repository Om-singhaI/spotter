import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Copy, LogOut } from "lucide-react";
import { ApiError, apiDelete, apiGet } from "../lib/api";
import {
  initial,
  plural,
  relativeDay,
  shortDate,
  type SquadDetail,
  type SquadMember,
} from "../squads/types";
import Leaderboard from "../squads/Leaderboard";
import SquadFeed from "../squads/SquadFeed";
import Page from "../ui/Page";

// The line under a member's name: who they are to you, or when they joined.
function subLine(m: SquadMember): string {
  if (m.is_me) return m.is_owner ? "You · Owner" : "You";
  return m.is_owner ? "Owner" : `Joined ${shortDate(m.joined_at)}`;
}

const headCell = "cap h-7 p-0 align-top";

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
    <Page
      title={squad?.name ?? "Squad"}
      back={{ label: "Squads", to: "/squads" }}
      eyebrow={
        squad && state === "ready"
          ? `Squad · ${plural(squad.member_count, "member")}${squad.is_owner ? " · you own it" : ""}`
          : undefined
      }
    >
      {notice && state === "ready" && (
        <p role="status" className="sec mt-3">
          {notice}
        </p>
      )}

      {state === "loading" && <p className="cap mt-6">Loading…</p>}

      {state === "missing" && (
        <p role="alert" className="sec mt-6">
          You are not in this squad.{" "}
          <Link to="/squads" className="link py-3 text-ink">
            Back to your squads
          </Link>
        </p>
      )}

      {state === "error" && (
        <p role="alert" className="alert mt-6">
          Could not load this squad.{" "}
          <button type="button" onClick={load} className="link -my-3 py-3">
            Retry
          </button>
        </p>
      )}

      {squad && state === "ready" && (
        <>
          <div className="mt-6 border-t border-b border-t-ink border-b-rule py-4">
            <h2 className="cap">Join code</h2>
            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
              <p className="num-xl tracking-[0.14em]">
                <span className="select-all" aria-hidden="true">
                  {squad.join_code}
                </span>
                <span className="sr-only">{squad.join_code.split("").join(" ")}</span>
              </p>
              <button type="button" onClick={copyCode} className="btn-outline">
                <Copy size={18} strokeWidth={1.75} aria-hidden="true" />
                Copy code
              </button>
            </div>
            <p className="cap mt-1 min-h-4" aria-live="polite">
              {copied === "copied"
                ? "Copied"
                : copied === "failed"
                  ? "Select the code to copy it"
                  : ""}
            </p>
            <p className="sec mt-2">Anyone with this code can join.</p>
          </div>

          <SquadFeed key={squad.id} squadId={squad.id} />
          <Leaderboard squadId={squad.id} />

          <table aria-label="Members" className="mt-7 w-full table-fixed">
            <thead>
              <tr className="border-b border-ink">
                <th scope="col" className={`${headCell} text-left`}>
                  Member
                </th>
                <th scope="col" className={`${headCell} w-[52px] text-right`}>
                  7 days
                </th>
                <th scope="col" className={`${headCell} w-9 text-right`}>
                  PRs
                </th>
                <th scope="col" className={`${headCell} w-[76px] text-right`}>
                  Last
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map((m) => {
                const idle = m.workouts_7d === 0;
                return (
                  <tr key={m.user_id} className="border-b border-rule">
                    <th scope="row" className="h-[60px] py-1.5 pr-2 pl-0 text-left font-normal">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="av max-[359px]:hidden" aria-hidden="true">
                          {initial(m.display_name)}
                        </span>
                        <div className="min-w-0">
                          <p
                            title={m.display_name}
                            className="line-clamp-2 text-base leading-5 font-medium break-words"
                          >
                            {m.display_name}
                          </p>
                          <p className="mt-px truncate text-xs leading-4 text-muted">
                            {subLine(m)}
                          </p>
                        </div>
                      </div>
                    </th>
                    <td
                      className={`num p-0 text-right text-base leading-5 font-medium ${
                        idle ? "text-muted" : ""
                      }`}
                    >
                      {m.workouts_7d}
                    </td>
                    <td
                      className={`num p-0 text-right text-base leading-5 font-medium ${
                        idle && m.records_7d === 0 ? "text-muted" : ""
                      }`}
                    >
                      {m.records_7d}
                    </td>
                    <td className="p-0 text-right text-[13px] leading-[18px] text-ink-2 first-letter:uppercase">
                      {m.last_workout_at ? relativeDay(m.last_workout_at) : "Never"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="cap mt-2.5">Workouts and PRs, last 7 days</p>
          {alone && <p className="sec mt-3">Just you so far. Share the code.</p>}

          <div className="mt-auto pt-8">
            {leaveError && (
              <p role="alert" className="alert mb-2">
                Could not leave the squad.
              </p>
            )}
            <button
              type="button"
              onClick={leave}
              disabled={leaving}
              className={`btn-quiet ${confirmLeave ? "is-armed" : ""}`}
            >
              <LogOut size={18} strokeWidth={1.75} className="flex-none" aria-hidden="true" />
              {confirmLeave
                ? alone
                  ? "Tap again to leave and delete the squad"
                  : "Tap again to leave"
                : "Leave squad"}
            </button>
          </div>
        </>
      )}
    </Page>
  );
}
