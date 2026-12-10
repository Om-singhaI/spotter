import { sql } from "../db.js";
import type { DayCount } from "./weeks.js";

export type Profile = {
  id: string;
  display_name: string;
  weight_unit: "kg" | "lb";
  share_numbers: boolean;
};

// The profile row is created on the first authenticated request, so there is no auth trigger.
export async function ensureProfile(id: string, fallbackName: string): Promise<Profile> {
  await sql`
    insert into public.profiles (id, display_name)
    values (${id}, ${fallbackName})
    on conflict (id) do nothing
  `;
  const [row] = await sql<Profile[]>`
    select id, display_name, weight_unit, share_numbers
    from public.profiles
    where id = ${id}
  `;
  return row;
}

// Only the authenticated user's display preference is updated; workout data remains in kg.
export async function updateWeightUnit(id: string, unit: "kg" | "lb"): Promise<Profile> {
  const [row] = await sql<Profile[]>`
    update public.profiles
    set weight_unit = ${unit}
    where id = ${id}
    returning id, display_name, weight_unit, share_numbers
  `;
  return row;
}

// Remembers the zone the browser reports, creating the profile when this is the first
// request to arrive. The row is only written when the zone differs. False means Postgres
// does not know the name: the check on profiles.timezone refused it and nothing was stored.
export async function saveTimezone(id: string, fallbackName: string, tz: string): Promise<boolean> {
  try {
    await sql`
      insert into public.profiles as p (id, display_name, timezone)
      values (${id}, ${fallbackName}, ${tz})
      on conflict (id) do update set timezone = excluded.timezone
      where p.timezone <> excluded.timezone
    `;
    return true;
  } catch (err) {
    if ((err as { code?: string }).code === "22023") return false;
    throw err;
  }
}

export type SessionDays = { timezone: string; today: string; days: DayCount[] };

// The local days the lifter finished a session on, newest first, with today's date in the
// same zone. A session is a finished workout with at least one set, and it belongs to the
// day its first set was lifted, not to the Start or Finish tap. Days go out as text so no
// Date object can shift them. Always one row, even for a lifter with no profile yet.
export async function sessionDays(userId: string): Promise<SessionDays> {
  const [row] = await sql<SessionDays[]>`
    with zone as (
      select coalesce(
        (select p.timezone from public.profiles p where p.id = ${userId}),
        'America/New_York'
      ) as tz
    ),
    sessions as (
      select w.id, min(s.performed_at) as lifted_at
      from public.workouts w
      join public.workout_sets s on s.workout_id = w.id
      where w.user_id = ${userId}
        and w.finished_at is not null
      group by w.id
    ),
    days as (
      select (x.lifted_at at time zone z.tz)::date as day, count(*)::int as sessions
      from sessions x
      cross join zone z
      group by 1
    )
    select z.tz as timezone,
           to_char(now() at time zone z.tz, 'YYYY-MM-DD') as today,
           coalesce(
             (select json_agg(json_build_object('day', to_char(d.day, 'YYYY-MM-DD'), 'sessions', d.sessions)
                              order by d.day desc)
              from days d),
             '[]'::json
           ) as days
    from zone z
  `;
  return row;
}
