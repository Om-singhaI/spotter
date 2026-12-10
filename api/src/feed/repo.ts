import { sql } from "../db.js";

export const FEED_LIMIT = 20;

// One thing that happened in the squad: a set that was a record, or a finished workout. The
// id names the set or the workout, never the personal_records row, because a recompute
// deletes and replays those rows.
export type FeedEvent = {
  id: string;
  type: "record" | "workout";
  occurred_at: Date;
  user_id: string;
  display_name: string;
  is_me: boolean;
  exercise_name: string | null;
  kinds: string[] | null;
  // kilograms and reps as logged, and only when the member who lifted them shares numbers
  weight_kg: number | null;
  reps: number | null;
};

export type SquadFeed = { unit: "kg" | "lb"; events: FeedEvent[] };

// The squad feed from docs/database.md: the newest record sets and finished sessions of the
// squad's current members over the last 30 days. Null means the caller is not a member, or
// the squad does not exist. The numbers are decided here in SQL, also for the caller's own
// rows, so a weight that is not shared never leaves the database.
export async function squadFeed(
  userId: string,
  squadId: string,
  limit = FEED_LIMIT,
): Promise<SquadFeed | null> {
  const [me] = await sql<{ weight_unit: "kg" | "lb" }[]>`
    select p.weight_unit
    from public.squad_members me
    join public.profiles p on p.id = me.user_id
    where me.squad_id = ${squadId} and me.user_id = ${userId}
  `;
  if (!me) return null;
  const events = await sql<FeedEvent[]>`
    with members as (
      -- the join on the caller's own row is the authorization check, as in squadDetail
      select m.user_id, p.display_name, p.share_numbers
      from public.squad_members me
      join public.squad_members m on m.squad_id = me.squad_id
      join public.profiles p on p.id = m.user_id
      where me.squad_id = ${squadId} and me.user_id = ${userId}
    ),
    records as (
      -- one event per set, however many kinds it beat
      select m.user_id, m.display_name, m.share_numbers,
             r.set_id, r.exercise_id, r.achieved_at,
             array_agg(r.kind order by r.kind) as kinds
      from members m
      join public.personal_records r
        on r.user_id = m.user_id and r.achieved_at >= now() - interval '30 days'
      group by m.user_id, m.display_name, m.share_numbers, r.set_id, r.exercise_id, r.achieved_at
      order by r.achieved_at desc, r.set_id
      limit ${limit}
    ),
    finished as (
      -- only a session, a finished workout with at least one set, as streaks and the
      -- leaderboard count it: Finish and the delete of a last set can overlap and leave none
      select m.user_id, m.display_name, w.id as workout_id, w.finished_at
      from members m
      join public.workouts w
        on w.user_id = m.user_id and w.finished_at >= now() - interval '30 days'
        and exists (select 1 from public.workout_sets s where s.workout_id = w.id)
      order by w.finished_at desc, w.id
      limit ${limit}
    )
    select 'record:' || r.set_id as id, 'record' as type, r.achieved_at as occurred_at,
           r.user_id, r.display_name, (r.user_id = ${userId}::uuid) as is_me,
           e.name as exercise_name, r.kinds,
           case when r.share_numbers then s.weight_kg::float8 end as weight_kg,
           case when r.share_numbers then s.reps end as reps
    from records r
    join public.exercises e on e.id = r.exercise_id
    -- the set is read only for a member who shares; otherwise the numbers never leave the database
    left join public.workout_sets s on s.id = r.set_id and r.share_numbers
    union all
    select 'workout:' || f.workout_id, 'workout', f.finished_at,
           f.user_id, f.display_name, (f.user_id = ${userId}::uuid),
           null::text, null::text[], null::float8, null::int
    from finished f
    order by occurred_at desc, id
    limit ${limit}
  `;
  return { unit: me.weight_unit, events };
}
