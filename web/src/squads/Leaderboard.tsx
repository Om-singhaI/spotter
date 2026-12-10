import { useEffect, useState } from "react";
import { ApiError, apiGet } from "../lib/api";
import Section from "../ui/Section";

export type LeaderboardEntry = {
  rank: number;
  user_id: string;
  display_name: string;
  is_me: boolean;
  sessions: number;
  records: number;
  last_session_at: string | null;
};

export type LeaderboardData = { window_days: number; entries: LeaderboardEntry[] };

type LoadState = "loading" | "ready" | "hidden" | "error";

const headCell = "cap h-8 p-0 align-middle";
const figure = "num p-0 text-right text-base leading-5 font-medium";

// Who showed up most in the last four weeks, then who beat their own numbers most. The API
// decides the order and sends counts only, so nothing here sorts and no weight is shown.
export default function Leaderboard({ squadId }: { squadId: string }) {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setState("loading");
    apiGet<LeaderboardData>(`/squads/${squadId}/leaderboard`)
      .then((data) => {
        if (!active) return;
        setEntries(data.entries);
        setState("ready");
      })
      .catch((err: unknown) => {
        if (!active) return;
        // 404: no longer in the squad, which the page says itself, or the API is one deploy
        // behind the web app. Either way there is no board to show.
        setState(err instanceof ApiError && err.status === 404 ? "hidden" : "error");
      });
    return () => {
      active = false;
    };
  }, [squadId, attempt]);

  if (state === "hidden") return null;

  return (
    <Section title="Leaderboard" aside="Last 4 weeks">
      {state === "loading" && <p className="cap mt-3">Loading…</p>}

      {state === "error" && (
        <p role="alert" className="alert mt-3">
          Could not load the leaderboard.{" "}
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="link -my-3 py-3"
          >
            Retry
          </button>
        </p>
      )}

      {state === "ready" && (
        <>
          <table aria-label="Leaderboard" className="w-full table-fixed">
            <thead>
              <tr className="border-b border-rule">
                <th scope="col" aria-label="Rank" className={`${headCell} w-9 pl-2 text-left`}>
                  #
                </th>
                <th scope="col" className={`${headCell} text-left`}>
                  Member
                </th>
                <th scope="col" className={`${headCell} w-[68px] text-right`}>
                  Sessions
                </th>
                <th scope="col" className={`${headCell} w-12 pr-2 text-right`}>
                  PRs
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                // no session in the window reads quieter, the way the roster mutes idle members
                const idle = e.sessions === 0;
                return (
                  <tr
                    key={e.user_id}
                    aria-current={e.is_me ? "true" : undefined}
                    className={`border-b border-rule ${e.is_me ? "bg-paper-2" : ""} ${
                      idle ? "text-muted" : ""
                    }`}
                  >
                    <td
                      className={`num h-12 p-0 pl-2 text-left text-[13px] leading-[18px] ${
                        idle ? "" : "text-ink-2"
                      }`}
                    >
                      {e.rank}
                    </td>
                    <th scope="row" className="p-0 pr-2 text-left font-normal">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          title={e.display_name}
                          className="truncate text-base leading-5 font-medium"
                        >
                          {e.display_name}
                        </span>
                        {e.is_me && <span className="tag flex-none">you</span>}
                      </div>
                    </th>
                    <td className={figure}>{e.sessions}</td>
                    <td className={`${figure} pr-2`}>{e.records}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="cap mt-2.5">Finished workouts, then PRs. Never by weight.</p>
        </>
      )}
    </Section>
  );
}
