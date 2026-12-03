import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { apiGet } from "../lib/api";
import { useAuth } from "../auth/AuthProvider";
import Page from "../ui/Page";

export type Exercise = {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  primary_muscles: string[];
  images: string[];
};

// Pinned to one commit of the dataset so a change upstream never alters the app silently.
const IMAGE_BASE =
  "https://raw.githubusercontent.com/yuhonas/free-exercise-db/f00c92c7dcf1216a928a52c3706c7ce8e2f71ed5/exercises/";
// Matches the API's limit on the q parameter.
const MAX_QUERY = 60;
// How many the list asks for. A full page means there are probably more, and the count
// line says so instead of passing the page size off as the size of the library.
const PAGE = 20;

function Thumb({ path }: { path: string | undefined }) {
  const [failed, setFailed] = useState(false);
  if (!path || failed) {
    return <div className="h-12 w-12 shrink-0 rounded-md border border-rule-2 bg-paper-2" />;
  }
  return (
    <img
      src={IMAGE_BASE + path}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-12 w-12 shrink-0 rounded-md border border-rule-2 object-cover"
    />
  );
}

export default function ExercisesPage() {
  const { session, loading } = useAuth();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Exercise[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    let active = true;
    const handle = setTimeout(() => {
      setState("loading");
      apiGet<{ exercises: Exercise[] }>(`/exercises?limit=${PAGE}&q=${encodeURIComponent(q)}`)
        .then((data) => {
          if (!active) return;
          setResults(data.exercises);
          setState("ready");
        })
        .catch(() => {
          if (active) setState("error");
        });
    }, 250);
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
          : results.length === PAGE
            ? `First ${PAGE} shown. Search to narrow it down.`
            : `${results.length} ${results.length === 1 ? "exercise" : "exercises"}`;

  return (
    <Page
      title="Exercises"
      eyebrow="Library"
      // signed in lifters have the tab bar; a visitor needs a way back to the front page
      back={!loading && !session ? { label: "Spotter", to: "/" } : undefined}
    >
      <div className="relative mt-5">
        <Search
          size={18}
          strokeWidth={1.75}
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-0 -translate-y-1/2 text-muted"
        />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={MAX_QUERY}
          placeholder="Search by name or muscle"
          aria-label="Search exercises"
          autoFocus
          className="field pl-7"
        />
      </div>
      <p role="status" aria-live="polite" className={`mt-3 ${state === "error" ? "alert" : "cap"}`}>
        {status}
      </p>
      <ul aria-label="Exercises" aria-busy={state === "loading"} className="rows">
        {results.map((ex) => (
          <li key={ex.id} className="gap-3 py-2">
            <Thumb path={ex.images[0]} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{ex.name}</p>
              <p className="sec truncate">
                {[ex.primary_muscles.join(", "), ex.equipment].filter(Boolean).join(" · ")}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Page>
  );
}
