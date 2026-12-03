import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight, Search } from "lucide-react";
import { apiGet } from "../lib/api";
import Page from "../ui/Page";
import type { ExercisePick } from "./types";

type Props = {
  onPick: (exercise: ExercisePick) => void;
  onClose: () => void;
  // the workout page's own error line, shown under the title
  notice?: ReactNode;
};

export default function ExercisePicker({ onPick, onClose, notice }: Props) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ExercisePick[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    const handle = setTimeout(() => {
      setState("loading");
      apiGet<{ exercises: ExercisePick[] }>(`/exercises?q=${encodeURIComponent(q)}&limit=12`)
        .then((data) => {
          if (!active) return;
          setResults(data.exercises);
          setState("ready");
        })
        .catch(() => active && setState("error"));
    }, 200);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [q]);

  const status =
    state === "error"
      ? "Could not reach the API."
      : state === "loading"
        ? "Loading…"
        : results.length === 0
          ? "Nothing matches that."
          : "";

  return (
    <Page title="Add an exercise" back={{ label: "Workout", onClick: onClose }}>
      {notice}
      <div className="relative mt-5">
        <Search
          size={20}
          strokeWidth={2}
          className="pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 text-muted"
          aria-hidden="true"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search the library"
          aria-label="Search the library"
          maxLength={60}
          autoFocus
          className="field pl-8"
        />
      </div>
      <p role="status" aria-live="polite" className="cap mt-3 min-h-4">
        {status}
      </p>
      <ul className="rows mt-1" aria-busy={state === "loading"}>
        {results.map((ex) => (
          <li key={ex.id}>
            <button type="button" onClick={() => onPick(ex)} className="row-tap py-2">
              <span className="min-w-0 font-medium break-words">{ex.name}</span>
              <ChevronRight
                size={18}
                strokeWidth={2}
                className="flex-none text-muted"
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </Page>
  );
}
