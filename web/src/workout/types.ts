export type Workout = { id: string; started_at: string; finished_at: string | null };

export type WorkoutSet = {
  id: string;
  exercise_id: string;
  exercise_name: string;
  exercise_equipment?: string | null;
  weight_kg: number;
  reps: number;
  rpe: number | null;
  is_warmup: boolean;
  e1rm_kg: number;
  performed_at: string;
  records: string[];
};

export type CurrentWorkout = { workout: Workout | null; sets: WorkoutSet[] };

export type ExercisePick = { id: string; name: string; equipment?: string | null };

// Sets grouped by exercise in the order the exercises first appeared in the workout.
export function groupByExercise(
  sets: WorkoutSet[],
): { exercise: ExercisePick; sets: WorkoutSet[] }[] {
  const groups = new Map<string, { exercise: ExercisePick; sets: WorkoutSet[] }>();
  for (const s of sets) {
    const g = groups.get(s.exercise_id);
    if (g) g.sets.push(s);
    else
      groups.set(s.exercise_id, {
        exercise: { id: s.exercise_id, name: s.exercise_name, equipment: s.exercise_equipment },
        sets: [s],
      });
  }
  return [...groups.values()];
}

// A lift gets the plate line when the library says it is done with a barbell. The name is
// asked only when the equipment is not known: a custom lift, or a set from an API that did
// not send it yet. An E-Z bar or a machine is not a 45 lb bar, so neither counts.
export function usesBarbell(exercise: ExercisePick): boolean {
  if (exercise.equipment) return exercise.equipment.trim().toLowerCase() === "barbell";
  return /\bbarbell\b/i.test(exercise.name);
}

export type Best = {
  best_e1rm_kg: number;
  best_weight_kg: number;
  best_set: { weight_kg: number; reps: number; performed_at: string };
};

export const RECORD_LABELS: Record<string, string> = {
  max_weight: "heaviest weight",
  max_reps_at_weight: "most reps at this weight",
  max_e1rm: "best estimated one rep max",
};

export function recordLabels(kinds: string[]): string {
  return kinds.map((k) => RECORD_LABELS[k] ?? k).join(", ");
}

// "6:10 pm" for a workout started today, "Oct 31, 11:14 pm" for one left open from an
// earlier day, so an old session never reads as if it began this evening.
export function startedLabel(iso: string, now: Date = new Date()): string {
  const started = new Date(iso);
  const time = started.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (started.toDateString() === now.toDateString()) return time;
  return `${started.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}
