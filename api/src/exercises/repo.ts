import { sql } from "../db.js";

export type ExerciseSummary = {
  id: string;
  name: string;
  category: string;
  equipment: string | null;
  primary_muscles: string[];
  secondary_muscles: string[];
  images: string[];
};

// Escape the characters that mean something to LIKE, so a search for "100%" is literal.
export function likePattern(q: string, anchored = false): string {
  const escaped = q.replace(/[\\%_]/g, (c) => "\\" + c);
  return anchored ? escaped + "%" : "%" + escaped + "%";
}

// The words of a search, in the order typed.
export function searchWords(q: string): string[] {
  return q.trim().split(/\s+/).filter(Boolean);
}

// Library exercises only (owner_id is null). Every word of the search has to appear in the
// name or a primary muscle, in any order, so "squat barbell" and "bench press medium" find
// what the person means. Names that start with the whole term come first, then names that
// contain it as typed, then the rest.
export async function searchExercises(q: string, limit: number): Promise<ExerciseSummary[]> {
  const term = q.trim();
  const contains = likePattern(term);
  const starts = likePattern(term, true);
  const words = searchWords(term);
  // an empty list would be sent as a value, not as "no conditions"
  const everyWord =
    words.length === 0
      ? sql``
      : words.map(
          (word) =>
            sql`and (name || ' ' || array_to_string(primary_muscles, ' ')) ilike ${likePattern(word)}`,
        );
  return sql<ExerciseSummary[]>`
    select id, name, category, equipment, primary_muscles, secondary_muscles, images
    from public.exercises
    where owner_id is null
      ${everyWord}
    order by (name ilike ${starts}) desc, (name ilike ${contains}) desc, name
    limit ${limit}
  `;
}
