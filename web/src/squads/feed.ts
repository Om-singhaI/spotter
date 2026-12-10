import type { Unit } from "../lib/units";
import { plural, relativeDay } from "./types";

// One row of the squad feed: a set that was a record, or a finished workout.
export type FeedEvent = {
  id: string;
  type: "record" | "workout";
  occurred_at: string;
  user_id: string;
  display_name: string;
  is_me: boolean;
  exercise_name: string | null;
  kinds: string[] | null;
  // kilograms and reps as logged; null unless the member who lifted them shares numbers
  weight_kg: number | null;
  reps: number | null;
};

// unit is the viewer's own, so the feed needs no second call to show a weight.
export type SquadFeedResponse = { version: string; unit: Unit; events: FeedEvent[] };

// How often the squad page asks for the feed while its tab is in view.
export const POLL_MS = 12_000;

// "just now", "4 min ago", "2 hours ago", and from a day on the roster's wording. The time
// comes from the database's clock, so one slightly ahead of this device reads as just now.
export function relativeTime(iso: string, now: Date = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${plural(hours, "hour")} ago`;
  return relativeDay(iso, now);
}
