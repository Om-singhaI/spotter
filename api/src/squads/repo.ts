import { sql } from "../db.js";
import { LEADERBOARD_DAYS, type LeaderboardRow } from "./leaderboard.js";

export type SquadSummary = {
  id: string;
  name: string;
  member_count: number;
  is_owner: boolean;
  joined_at: Date;
};

export type NewSquad = { id: string; name: string; join_code: string; created_at: Date };

export type SquadHeader = {
  id: string;
  name: string;
  join_code: string;
  created_at: Date;
  is_owner: boolean;
  member_count: number;
};

// Counts only. Nothing here comes from workout_sets, so a squad mate never learns a weight.
export type SquadMember = {
  user_id: string;
  display_name: string;
  joined_at: Date;
  is_me: boolean;
  is_owner: boolean;
  last_workout_at: Date | null;
  workouts_7d: number;
  records_7d: number;
};

export type SquadDetail = { squad: SquadHeader; members: SquadMember[] };

export type JoinResult = { id: string; name: string; joined: boolean };

// Null means the code collided with an existing squad; the router draws another and retries.
// The creator joins in the same statement, so a squad can never exist without a member.
export async function createSquad(
  userId: string,
  name: string,
  code: string,
): Promise<NewSquad | null> {
  const [row] = await sql<NewSquad[]>`
    with s as (
      insert into public.squads (name, join_code, created_by)
      values (${name}, ${code}, ${userId}::uuid)
      on conflict (join_code) do nothing
      returning id, name, join_code, created_at
    ),
    m as (
      insert into public.squad_members (squad_id, user_id)
      select s.id, ${userId}::uuid from s
    )
    select id, name, join_code, created_at from s
  `;
  return row ?? null;
}

// Null means no squad has that code. Joining twice is harmless: joined is false the second
// time and the squad is returned either way.
export async function joinByCode(userId: string, code: string): Promise<JoinResult | null> {
  try {
    const [row] = await sql<JoinResult[]>`
      with s as (
        select id, name from public.squads where join_code = ${code}
      ),
      ins as (
        insert into public.squad_members (squad_id, user_id)
        select s.id, ${userId}::uuid from s
        on conflict (squad_id, user_id) do nothing
        returning squad_id
      )
      select s.id, s.name, exists (select 1 from ins) as joined from s
    `;
    return row ?? null;
  } catch (err) {
    // the squad vanished between the lookup and the insert: its last member just left
    if ((err as { code?: string }).code === "23503") return null;
    throw err;
  }
}

export function listSquads(userId: string): Promise<SquadSummary[]> {
  return sql<SquadSummary[]>`
    select s.id, s.name, me.joined_at,
           (s.created_by is not distinct from ${userId}::uuid) as is_owner,
           (select count(*)::int from public.squad_members m where m.squad_id = s.id) as member_count
    from public.squad_members me
    join public.squads s on s.id = me.squad_id
    where me.user_id = ${userId}
    order by me.joined_at desc, s.name
  `;
}

// The join on the caller's own membership row is the authorization check: a squad the
// caller is not in reads the same as one that does not exist.
export async function squadDetail(userId: string, squadId: string): Promise<SquadDetail | null> {
  const [header] = await sql<(SquadHeader & { created_by: string | null })[]>`
    select s.id, s.name, s.join_code, s.created_at, s.created_by,
           (s.created_by is not distinct from ${userId}::uuid) as is_owner,
           (select count(*)::int from public.squad_members c where c.squad_id = s.id) as member_count
    from public.squads s
    join public.squad_members me on me.squad_id = s.id and me.user_id = ${userId}
    where s.id = ${squadId}
  `;
  if (!header) return null;
  const { created_by, ...squad } = header;
  // Both workout figures go by when the sets were lifted, not by the Start or Finish tap, so
  // a workout left open overnight still reads as the day it was trained. Records are counted
  // per set, so one set that beat three kinds reads as one record.
  const members = await sql<SquadMember[]>`
    select m.user_id, p.display_name, m.joined_at,
           (m.user_id = ${userId}::uuid) as is_me,
           (m.user_id is not distinct from ${created_by}::uuid) as is_owner,
           (select max(s.performed_at) from public.workout_sets s
              join public.workouts w on w.id = s.workout_id
              where s.user_id = m.user_id and w.finished_at is not null) as last_workout_at,
           (select count(*)::int from public.workouts w
              where w.user_id = m.user_id and w.finished_at is not null
                and exists (select 1 from public.workout_sets s
                            where s.workout_id = w.id
                              and s.performed_at >= now() - interval '7 days')) as workouts_7d,
           (select count(distinct r.set_id)::int from public.personal_records r
              where r.user_id = m.user_id and r.achieved_at >= now() - interval '7 days') as records_7d
    from public.squad_members m
    join public.profiles p on p.id = m.user_id
    where m.squad_id = ${squadId}
    order by m.joined_at, m.user_id
  `;
  return { squad, members };
}

// The board's figures, one row per member in roster order; rankLeaderboard puts them in
// order. Null means the caller is not in the squad or it does not exist: the exists on the
// caller's own membership row is the authorization check, and a squad always has a member.
// A session is a finished workout with at least one set, dated by its first set, and since
// is local midnight 27 days before the member's today. Only counts and times are read. No
// weight, reps or estimate is selected, so share_numbers has nothing to hide here: never
// add one, not even for members who share.
export async function leaderboardRows(
  userId: string,
  squadId: string,
): Promise<LeaderboardRow[] | null> {
  const rows = await sql<LeaderboardRow[]>`
    with members as (
      select m.user_id, m.joined_at, p.display_name,
             (((now() at time zone p.timezone)::date - ${LEADERBOARD_DAYS - 1}::int)::timestamp
                at time zone p.timezone) as since
      from public.squad_members m
      join public.profiles p on p.id = m.user_id
      where m.squad_id = ${squadId}
        and exists (select 1 from public.squad_members me
                    where me.squad_id = ${squadId} and me.user_id = ${userId})
    )
    select m.user_id, m.display_name, m.joined_at,
           (m.user_id = ${userId}::uuid) as is_me,
           (select count(*)::int
              from (select min(s.performed_at) as lifted_at
                      from public.workouts w
                      join public.workout_sets s on s.workout_id = w.id
                      where w.user_id = m.user_id and w.finished_at is not null
                      group by w.id) x
              where x.lifted_at >= m.since) as sessions,
           (select count(distinct r.set_id)::int
              from public.personal_records r
              where r.user_id = m.user_id and r.achieved_at >= m.since) as records,
           (select max(s.performed_at)
              from public.workout_sets s
              join public.workouts w on w.id = s.workout_id
              where s.user_id = m.user_id and w.finished_at is not null) as last_session_at
    from members m
    order by m.joined_at, m.user_id
  `;
  return rows.length > 0 ? rows : null;
}

// False when the caller is not a member (or the squad is gone). The row lock on the squad
// serialises a leave against a concurrent join, whose foreign key check waits on it, so the
// last member leaving can never race a newcomer into a deleted squad. If the owner leaves,
// or the squad lost its owner to an account deletion, the longest standing member inherits
// it; when nobody is left, the squad and its code are deleted.
export async function leaveSquad(userId: string, squadId: string): Promise<boolean> {
  return sql.begin(async (tx) => {
    const locked = await tx`select id from public.squads where id = ${squadId} for update`;
    if (locked.length === 0) return false;
    const gone = await tx`
      delete from public.squad_members
      where squad_id = ${squadId} and user_id = ${userId}
      returning squad_id
    `;
    if (gone.length === 0) return false;
    await tx`
      update public.squads
      set created_by = (
        select m.user_id from public.squad_members m
        where m.squad_id = ${squadId}
        order by m.joined_at, m.user_id
        limit 1
      )
      where id = ${squadId} and (created_by = ${userId} or created_by is null)
    `;
    await tx`
      delete from public.squads s
      where s.id = ${squadId}
        and not exists (select 1 from public.squad_members m where m.squad_id = s.id)
    `;
    return true;
  });
}
