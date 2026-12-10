import { useEffect, useRef, useState } from "react";
import { ApiError, apiGet } from "../lib/api";
import { formatLifted, type Unit } from "../lib/units";
import Section from "../ui/Section";
import { recordLabels } from "../workout/types";
import { POLL_MS, relativeTime, type FeedEvent, type SquadFeedResponse } from "./feed";

const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

function FeedRow({ event, unit }: { event: FeedEvent; unit: Unit }) {
  const record = event.type === "record";
  const labels = recordLabels(event.kinds ?? []);
  return (
    <li className="py-2.5">
      <div className="min-w-0">
        <p className="leading-5 break-words">
          <span className="font-medium">{event.is_me ? "You" : event.display_name}</span>{" "}
          {record ? `set a personal record on ${event.exercise_name}` : "finished a workout"}
        </p>
        <p className="sec mt-0.5">
          {/* the numbers are only there when the member who lifted them shares them */}
          {record && event.weight_kg !== null && event.reps !== null && (
            <>
              <span className="num">
                {formatLifted(event.weight_kg, unit)} × {event.reps}
              </span>
              {" · "}
            </>
          )}
          <time dateTime={event.occurred_at}>{relativeTime(event.occurred_at)}</time>
        </p>
      </div>
      {record && (
        <span
          title={labels}
          className={`pr flex-none ${isToday(event.occurred_at) ? "" : "is-past"}`}
        >
          PR<span className="sr-only">: {labels}</span>
        </span>
      )}
    </li>
  );
}

// What the squad has been doing: records and finished workouts, newest first. The list is
// asked for again every few seconds while the tab is in view, and once when the person
// comes back to it. Each answer replaces the whole list, so a deleted set or a member who
// stops sharing numbers is gone from the screen by the next one.
export default function SquadFeed({ squadId }: { squadId: string }) {
  const [feed, setFeed] = useState<SquadFeedResponse | null>(null);
  const [failed, setFailed] = useState(false);
  // not a member any more, or an API that does not have the route yet: show nothing
  const [gone, setGone] = useState(false);
  // every answer bumps this, so "4 min ago" moves on even when nothing else changed
  const [, setTick] = useState(0);
  const retry = useRef(() => {});

  useEffect(() => {
    let active = true;
    let busy = false;
    let stopped = false;
    let version: string | null = null;

    // One request at a time, and none while the tab is hidden.
    async function refresh() {
      if (busy || stopped || document.visibilityState === "hidden") return;
      busy = true;
      try {
        const query = version === null ? "" : `?since=${encodeURIComponent(version)}`;
        const data = await apiGet<SquadFeedResponse | undefined>(`/squads/${squadId}/feed${query}`);
        if (!active) return;
        // no body is the API saying nothing changed since that version
        if (data) {
          version = data.version;
          setFeed(data);
        }
        setFailed(false);
        setTick((n) => n + 1);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
          stopped = true;
          setGone(true);
        } else {
          setFailed(true);
        }
      } finally {
        busy = false;
      }
    }

    retry.current = () => {
      setFailed(false);
      void refresh();
    };
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    const wake = () => void refresh();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      active = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, [squadId]);

  if (gone) return null;

  return (
    <Section title="Feed" aside="Last 30 days">
      {!feed && !failed && <p className="cap mt-3">Loading…</p>}

      {/* a poll that fails later keeps the list and says nothing */}
      {!feed && failed && (
        <p role="alert" className="alert mt-3">
          Could not load the feed.{" "}
          <button type="button" onClick={() => retry.current()} className="link -my-3 py-3">
            Retry
          </button>
        </p>
      )}

      {feed && feed.events.length === 0 && (
        <p className="sec mt-3">Nothing yet. Records and finished workouts show up here.</p>
      )}

      {feed && feed.events.length > 0 && (
        <ul className="rows" aria-label="Squad feed">
          {feed.events.map((event) => (
            <FeedRow key={event.id} event={event} unit={feed.unit} />
          ))}
        </ul>
      )}
    </Section>
  );
}
