\set ON_ERROR_STOP on
-- Spotter smoke test for supabase/migrations/20260928120000_init.sql. Seeds two users, then runs
-- the ghost row query, the record check, the squad leaderboard and the squad feed, each asserted
-- by a DO block. One transaction: a failed assertion stops psql before the commit, a pass keeps
-- the rows. Three more transactions follow and each is rolled back, so the kept rows stay as
-- they were: the streak query and the zone save on a lifter of their own, row level security as
-- a signed in user and as anon, and the unit switch with the set select behind the plate line.
begin;
insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.profiles (id, display_name, share_numbers) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Ana', false),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Ben', true);
-- two library exercises and one custom exercise owned by Ben
insert into public.exercises (id, owner_id, name, category) values
  ('Barbell_Bench_Press_-_Medium_Grip', null, 'Barbell Bench Press - Medium Grip', 'strength'),
  ('Barbell_Squat', null, 'Barbell Squat', 'strength'),
  ('cccccccc-0000-4000-8000-00000000000c', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Band Row', 'strength')
-- the seed may already have loaded the two library rows; keep whatever is there
on conflict (id) do nothing;
-- Ana trained 10 days and 1 day ago, Ben 40 days and 2 days ago, and those four are finished.
-- Ben also has a workout open right now, which is not a session until he finishes it, and one
-- he finished two hours ago that was left with no sets, which is no session at all: Finish and
-- the delete of a last set can overlap and leave one like it behind.
insert into public.workouts (id, user_id, started_at, finished_at) values
  ('a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now() - interval '10 days', now() - interval '10 days' + interval '1 hour'),
  ('a2a2a2a2-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', now() - interval '1 day',   now() - interval '1 day'   + interval '1 hour'),
  ('b1b1b1b1-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', now() - interval '40 days', now() - interval '40 days' + interval '1 hour'),
  ('b2b2b2b2-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', now() - interval '2 days',  now() - interval '2 days'  + interval '1 hour'),
  ('b3b3b3b3-0000-4000-8000-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', now() - interval '1 hour',  null),
  ('b4b4b4b4-0000-4000-8000-000000000004', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', now() - interval '3 hours', now() - interval '2 hours');
-- Ana's first bench day has a flagged warmup at the working weight with more reps than her new
-- set, so a record check that ignores is_warmup fails below. The set in Ben's open workout
-- beats nothing he has lifted before, so it earns no record.
insert into public.workout_sets (id, workout_id, user_id, exercise_id, weight_kg, reps, rpe, is_warmup, performed_at) values
  ('dddddddd-0000-4000-8000-000000000001', 'a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Barbell_Bench_Press_-_Medium_Grip',    100, 8,  null, true,  now() - interval '10 days' + interval '1 min'),
  ('dddddddd-0000-4000-8000-000000000002', 'a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Barbell_Bench_Press_-_Medium_Grip',    100, 5,  8,    false, now() - interval '10 days' + interval '5 min'),
  ('dddddddd-0000-4000-8000-000000000003', 'a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Barbell_Bench_Press_-_Medium_Grip',    105, 1,  9.5,  false, now() - interval '10 days' + interval '10 min'),
  ('dddddddd-0000-4000-8000-000000000004', 'a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Barbell_Squat',                        140, 5,  null, false, now() - interval '10 days' + interval '20 min'),
  ('dddddddd-0000-4000-8000-000000000005', 'a2a2a2a2-0000-4000-8000-000000000002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Barbell_Bench_Press_-_Medium_Grip',    100, 7,  9,    false, now() - interval '1 day'   + interval '5 min'),
  ('dddddddd-0000-4000-8000-000000000011', 'b1b1b1b1-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Barbell_Bench_Press_-_Medium_Grip',    80,  6,  null, false, now() - interval '40 days' + interval '5 min'),
  ('dddddddd-0000-4000-8000-000000000012', 'b2b2b2b2-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Barbell_Bench_Press_-_Medium_Grip',    90,  6,  null, false, now() - interval '2 days'  + interval '5 min'),
  ('dddddddd-0000-4000-8000-000000000013', 'b2b2b2b2-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'cccccccc-0000-4000-8000-00000000000c', 20,  12, null, false, now() - interval '2 days'  + interval '10 min'),
  ('dddddddd-0000-4000-8000-000000000014', 'b3b3b3b3-0000-4000-8000-000000000003', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Barbell_Bench_Press_-_Medium_Grip',    90,  5,  null, false, now() - interval '1 hour'  + interval '5 min');
-- records the API would already hold: each first work set is a record of all three kinds and
-- Ana's 105 x 1 only beat max_weight. Her newest set is checked below, not seeded.
insert into public.personal_records (user_id, exercise_id, set_id, kind, achieved_at)
select s.user_id, s.exercise_id, s.id, k.kind, s.performed_at
from public.workout_sets s, unnest(array['max_weight', 'max_reps_at_weight', 'max_e1rm']) as k(kind)
where s.id in ('dddddddd-0000-4000-8000-000000000002', 'dddddddd-0000-4000-8000-000000000004', 'dddddddd-0000-4000-8000-000000000011', 'dddddddd-0000-4000-8000-000000000012')
   or (s.id = 'dddddddd-0000-4000-8000-000000000003' and k.kind = 'max_weight');
insert into public.squads (id, name, join_code, created_by) values
  ('eeeeeeee-0000-4000-8000-00000000000e', 'Purdue Iron', 'SPOT42', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
insert into public.squad_members (squad_id, user_id) values
  ('eeeeeeee-0000-4000-8000-00000000000e', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('eeeeeeee-0000-4000-8000-00000000000e', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

-- 1. Ghost row: Ana opens bench inside her current workout a2a2. Expected: the three bench sets
--    of a1a1 in order, warmup included, nothing from the squat and nothing from Ben.
create temp table ghost as
select s.workout_id, s.weight_kg, s.reps, s.rpe, s.is_warmup, s.performed_at
from public.workout_sets s
where s.exercise_id = 'Barbell_Bench_Press_-_Medium_Grip'
  and s.workout_id = (
    select g.workout_id from public.workout_sets g
    where g.user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
      and g.exercise_id = 'Barbell_Bench_Press_-_Medium_Grip'
      and g.workout_id <> 'a2a2a2a2-0000-4000-8000-000000000002'
    order by g.performed_at desc limit 1)
order by s.performed_at, s.id;
select * from ghost;
do $$ declare got text; begin
  select string_agg(weight_kg || 'x' || reps || case when is_warmup then '*' else '' end, ' ' order by performed_at)
    into got from ghost;
  if got is distinct from '100.000x8* 100.000x5 105.000x1' then
    raise exception 'ghost row: expected 100.000x8* 100.000x5 105.000x1, got %', coalesce(got, 'nothing');
  end if;
  if (select count(distinct workout_id) from ghost) <> 1
     or (select min(workout_id::text) from ghost) <> 'a1a1a1a1-0000-4000-8000-000000000001' then
    raise exception 'ghost row: sets came from the wrong workout';
  end if;
end $$;

-- 2. Record check for Ana's new set, 100 kg x 7 in a2a2, against her earlier non warmup bench sets,
--    the way the API does it: 105 x 1 blocks max_weight, 100 x 5 loses on reps at that weight and
--    e1rm 123.333 beats 116.667. Expected: max_e1rm and max_reps_at_weight.
create temp table record_check as
with n as (select * from public.workout_sets where id = 'dddddddd-0000-4000-8000-000000000005'),
prior as (
  select p.weight_kg, p.reps, p.e1rm_kg
  from public.workout_sets p join n on p.user_id = n.user_id and p.exercise_id = n.exercise_id
  where p.performed_at < n.performed_at and not p.is_warmup)
select 'max_weight' as kind from n
where not exists (select 1 from prior where prior.weight_kg >= n.weight_kg)
union all
select 'max_reps_at_weight' from n
where not exists (select 1 from prior where prior.weight_kg = n.weight_kg and prior.reps >= n.reps)
union all
select 'max_e1rm' from n
where not exists (select 1 from prior where prior.e1rm_kg >= n.e1rm_kg);
select * from record_check;
do $$ declare got text; begin
  select string_agg(kind, ',' order by kind) into got from record_check;
  if got is distinct from 'max_e1rm,max_reps_at_weight' then
    raise exception 'record check: expected max_e1rm,max_reps_at_weight, got %', coalesce(got, 'nothing');
  end if;
end $$;
-- write them as the API would; the composite foreign key pins each row to its set
insert into public.personal_records (user_id, exercise_id, set_id, kind, achieved_at)
select n.user_id, n.exercise_id, n.id, r.kind, n.performed_at
from record_check r, public.workout_sets n where n.id = 'dddddddd-0000-4000-8000-000000000005'
on conflict (set_id, kind) do nothing;

-- 3. Leaderboard, as Ana asks for it. A session is a finished workout with at least one set,
--    dated by its first set, and the window is each member's last 28 local days. Nothing here
--    reads a weight. Expected: Ana 2 sessions and 4 record sets, Ben 1 session and 1 record
--    set because his workout 40 days ago is outside the window, the one he has open is not
--    a session yet and the one he finished with no sets never will be. Ana's last session is
--    the more recent one, because the set Ben logged an hour ago is in that open workout.
--    Someone outside the squad gets no rows at all.
prepare leaderboard(uuid, uuid) as
with members as (
  select m.user_id, m.joined_at, p.display_name,
         (((now() at time zone p.timezone)::date - 27)::timestamp at time zone p.timezone) as since
  from public.squad_members m
  join public.profiles p on p.id = m.user_id
  where m.squad_id = $1
    and exists (select 1 from public.squad_members me
                where me.squad_id = $1 and me.user_id = $2)
)
select m.user_id, m.display_name, m.joined_at,
       (m.user_id = $2) as is_me,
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
order by m.joined_at, m.user_id;
create temp table leaderboard as
  execute leaderboard('eeeeeeee-0000-4000-8000-00000000000e', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
create temp table leaderboard_outsider as
  execute leaderboard('eeeeeeee-0000-4000-8000-00000000000e', 'ffffffff-ffff-4fff-8fff-ffffffffffff');
select display_name, is_me, sessions, records from leaderboard;
do $$ declare ana record; ben record; begin
  select * into strict ana from leaderboard where display_name = 'Ana';
  select * into strict ben from leaderboard where display_name = 'Ben';
  if (select count(*) from leaderboard) <> 2
     or ana.is_me is not true or ben.is_me is not false
     or ana.sessions is distinct from 2 or ana.records is distinct from 4
     or ben.sessions is distinct from 1 or ben.records is distinct from 1
     or (ana.last_session_at > ben.last_session_at) is not true then
    raise exception 'leaderboard wrong: Ana %, Ben %', ana, ben;
  end if;
  if (select count(*) from leaderboard_outsider) <> 0 then
    raise exception 'leaderboard: someone outside the squad can read it';
  end if;
end $$;

-- 4. Squad feed. Expected for Ana: eight events from the last 30 days, newest first (Ben's first
--    workout and its record are 40 days old and stay out). The workout Ben finished with no
--    sets is the newest thing anyone finished, and it is no event, because only a session is
--    one. A set that beat several kinds is one event. Ben shares his numbers, so his record
--    carries 90 x 6; Ana does not, so hers carry none. Someone outside the squad gets nothing.
--    A temp table keeps no order of its own, so the order is checked by asking for two events:
--    the newest workout and the newest record must be the two that come back.
prepare squad_feed(uuid, uuid, int) as
with members as (
  select m.user_id, p.display_name, p.share_numbers
  from public.squad_members me
  join public.squad_members m on m.squad_id = me.squad_id
  join public.profiles p on p.id = m.user_id
  where me.squad_id = $1 and me.user_id = $2
),
records as (
  select m.user_id, m.display_name, m.share_numbers,
         r.set_id, r.exercise_id, r.achieved_at,
         array_agg(r.kind order by r.kind) as kinds
  from members m
  join public.personal_records r
    on r.user_id = m.user_id and r.achieved_at >= now() - interval '30 days'
  group by m.user_id, m.display_name, m.share_numbers, r.set_id, r.exercise_id, r.achieved_at
  order by r.achieved_at desc, r.set_id
  limit $3
),
finished as (
  select m.user_id, m.display_name, w.id as workout_id, w.finished_at
  from members m
  join public.workouts w
    on w.user_id = m.user_id and w.finished_at >= now() - interval '30 days'
    and exists (select 1 from public.workout_sets s where s.workout_id = w.id)
  order by w.finished_at desc, w.id
  limit $3
)
select 'record:' || r.set_id as id, 'record' as type, r.achieved_at as occurred_at,
       r.user_id, r.display_name, (r.user_id = $2) as is_me,
       e.name as exercise_name, r.kinds,
       case when r.share_numbers then s.weight_kg::float8 end as weight_kg,
       case when r.share_numbers then s.reps end as reps
from records r
join public.exercises e on e.id = r.exercise_id
left join public.workout_sets s on s.id = r.set_id and r.share_numbers
union all
select 'workout:' || f.workout_id, 'workout', f.finished_at,
       f.user_id, f.display_name, (f.user_id = $2),
       null::text, null::text[], null::float8, null::int
from finished f
order by occurred_at desc, id
limit $3;
create temp table feed as
  execute squad_feed('eeeeeeee-0000-4000-8000-00000000000e', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 20);
create temp table feed_outsider as
  execute squad_feed('eeeeeeee-0000-4000-8000-00000000000e', '99999999-9999-4999-8999-999999999999', 20);
create temp table feed_newest as
  execute squad_feed('eeeeeeee-0000-4000-8000-00000000000e', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 2);
select * from feed;
do $$ declare got text; begin
  select string_agg(type || ':' || display_name || coalesce(':' || weight_kg || 'x' || reps, ''), ' ' order by occurred_at desc, id)
    into got from feed;
  if got is distinct from 'workout:Ana record:Ana workout:Ben record:Ben:90x6 workout:Ana record:Ana record:Ana record:Ana' then
    raise exception 'squad feed: wrong events, times or numbers, got %', coalesce(got, 'nothing');
  end if;
  select string_agg(id, ' ' order by id) into got from feed_newest;
  if got is distinct from 'record:dddddddd-0000-4000-8000-000000000005 workout:a2a2a2a2-0000-4000-8000-000000000002' then
    raise exception 'squad feed: not newest first, a limit of two gave %', coalesce(got, 'nothing');
  end if;
  if (select kinds from feed where id = 'record:dddddddd-0000-4000-8000-000000000005')
     is distinct from array['max_e1rm', 'max_reps_at_weight'] then
    raise exception 'squad feed: a set that beat two kinds should be one event that names both';
  end if;
  if exists (select 1 from feed where is_me is distinct from (display_name = 'Ana')) then
    raise exception 'squad feed: is_me should mark Ana''s events and only hers';
  end if;
  if (select count(*) from feed_outsider) <> 0 then
    raise exception 'squad feed: someone outside the squad can read it';
  end if;
end $$;
commit;

-- =============================================================================
-- Streaks: the zone save and session_days, run on a lifter who exists only
-- inside this transaction, so none of it is kept. Cy starts in New York and the
-- save moves him to Chicago, where Sunday 6 December 2026 ends at 06:00 UTC on
-- the 7th. One workout was started on the Saturday and has a set a second
-- before that midnight and one on the stroke, the next starts on the stroke and
-- a third is that Monday evening. Expected: one session on the 6th, dated by
-- its first set, and two on the 7th. His finished workout with no sets, his
-- open workout and everything Ana and Ben lifted add nothing. A zone Postgres
-- does not know is refused and Chicago stays. Someone with no profile gets New
-- York and no days.
-- =============================================================================

begin;
insert into auth.users (id) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
insert into public.profiles (id, display_name) values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Cy');
-- the statement the API saves the browser's zone with
insert into public.profiles as p (id, display_name, timezone)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Cy', 'America/Chicago')
on conflict (id) do update set timezone = excluded.timezone
where p.timezone <> excluded.timezone;
-- the API reads 22023, invalid_parameter_value, as: keep the zone already stored
do $$ begin
  insert into public.profiles as p (id, display_name, timezone)
  values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Cy', 'Mars/Olympus_Mons')
  on conflict (id) do update set timezone = excluded.timezone
  where p.timezone <> excluded.timezone;
  raise exception 'streaks: a zone Postgres does not know was stored';
exception
  when invalid_parameter_value then
    null;
end $$;
insert into public.workouts (id, user_id, started_at, finished_at) values
  ('c1c1c1c1-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12-05 18:00+00', '2026-12-07 06:00+00'),
  ('c2c2c2c2-0000-4000-8000-000000000002', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12-07 06:00+00', '2026-12-07 07:00+00'),
  ('c3c3c3c3-0000-4000-8000-000000000003', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12-08 01:00+00', '2026-12-08 02:00+00'),
  ('c4c4c4c4-0000-4000-8000-000000000004', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12-08 20:00+00', '2026-12-08 21:00+00'),
  ('c5c5c5c5-0000-4000-8000-000000000005', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', '2026-12-09 20:00+00', null);
insert into public.workout_sets (workout_id, user_id, exercise_id, weight_kg, reps, performed_at) values
  ('c1c1c1c1-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Barbell_Squat', 100, 5, '2026-12-07 05:59:59+00'),
  ('c1c1c1c1-0000-4000-8000-000000000001', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Barbell_Squat', 100, 5, '2026-12-07 06:00:00+00'),
  ('c2c2c2c2-0000-4000-8000-000000000002', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Barbell_Squat', 100, 5, '2026-12-07 06:00:00+00'),
  ('c3c3c3c3-0000-4000-8000-000000000003', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Barbell_Squat', 100, 5, '2026-12-08 01:05:00+00'),
  ('c5c5c5c5-0000-4000-8000-000000000005', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Barbell_Squat', 100, 5, '2026-12-09 20:05:00+00');
-- word for word the text in docs/database.md and in the API; a unit test holds the three together
prepare session_days(uuid) as
with zone as (
  select coalesce(
    (select p.timezone from public.profiles p where p.id = $1),
    'America/New_York'
  ) as tz
),
sessions as (
  select w.id, min(s.performed_at) as lifted_at
  from public.workouts w
  join public.workout_sets s on s.workout_id = w.id
  where w.user_id = $1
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
from zone z;
create temp table streak_days as
  execute session_days('cccccccc-cccc-4ccc-8ccc-cccccccccccc');
create temp table streak_days_nobody as
  execute session_days('99999999-9999-4999-8999-999999999999');
select * from streak_days;
do $$ declare cy record; nobody record; begin
  select * into strict cy from streak_days;
  select * into strict nobody from streak_days_nobody;
  if cy.timezone is distinct from 'America/Chicago'
     or cy.today is distinct from to_char(now() at time zone 'America/Chicago', 'YYYY-MM-DD')
     or cy.days::jsonb is distinct from '[{"day": "2026-12-07", "sessions": 2}, {"day": "2026-12-06", "sessions": 1}]' then
    raise exception 'streaks: expected Chicago with two sessions on the 7th and one on the 6th, got %', cy;
  end if;
  if nobody.timezone is distinct from 'America/New_York' or nobody.days::jsonb is distinct from '[]' then
    raise exception 'streaks: someone with no profile should get New York and no days, got %', nobody;
  end if;
end $$;
rollback;

-- =============================================================================
-- Row level security: the same data seen through a user JWT and through anon.
-- The Express API connects as postgres, which owns the tables and bypasses RLS,
-- so this is the only place the policies get exercised until the web app talks
-- to Postgres directly.
-- =============================================================================

begin;

-- remember Ben's real set count while still bypassing RLS
select set_config('smoke.ben_sets', (select count(*)::text from public.workout_sets where user_id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), true);

-- become Ben. Newer Supabase versions read the json claims, older local images read
-- request.jwt.claim.sub, so set both.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
set local role authenticated;

do $$
declare
  seen_total int;
  seen_ana   int;
  seen_profiles int;
begin
  select count(*) into seen_total from public.workout_sets;
  select count(*) into seen_ana from public.workout_sets where user_id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  select count(*) into seen_profiles from public.profiles;
  if seen_total <> current_setting('smoke.ben_sets')::int then
    raise exception 'RLS: Ben sees % sets but owns %', seen_total, current_setting('smoke.ben_sets');
  end if;
  if seen_ana <> 0 then
    raise exception 'RLS: Ben can see % of Ana''s sets', seen_ana;
  end if;
  if seen_profiles <> 2 then
    raise exception 'RLS: Ben should see his own profile and his squad mate, saw %', seen_profiles;
  end if;
end $$;

reset role;

-- become anon: no table access at all
set local role anon;

do $$
begin
  perform count(*) from public.workout_sets;
  raise exception 'RLS: anon can read workout_sets';
exception
  when insufficient_privilege then
    null;
end $$;

reset role;
rollback;

-- =============================================================================
-- Units and the plate line: the two statements the API runs for them, on the same
-- people. Rolled back, so the rows stay as the first transaction left them.
-- =============================================================================

begin;

-- what a unit switch must leave alone: every stored set, every record, Ben's profile
select set_config('smoke.sets', (select md5(string_agg(s::text, ',' order by s.id)) from public.workout_sets s), true);
select set_config('smoke.records', (select count(*)::text from public.personal_records), true);
select set_config('smoke.ben', (select md5(p::text) from public.profiles p where p.id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), true);

-- Unit switch: Ana changes to kilograms, the way PATCH /me saves it. Expected: her profile
-- says kg and nothing else is different, since weights stay stored in kilograms.
update public.profiles
set weight_unit = 'kg'
where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
returning id, display_name, weight_unit, share_numbers;
do $$ begin
  if (select weight_unit from public.profiles where id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') <> 'kg' then
    raise exception 'unit switch: Ana is not in kg';
  end if;
  if (select md5(p::text) from public.profiles p where p.id = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')
     is distinct from current_setting('smoke.ben') then
    raise exception 'unit switch: Ben''s profile changed with Ana''s';
  end if;
  if (select md5(string_agg(s::text, ',' order by s.id)) from public.workout_sets s) is distinct from current_setting('smoke.sets')
     or (select count(*)::text from public.personal_records) is distinct from current_setting('smoke.records') then
    raise exception 'unit switch: a stored set or record changed';
  end if;
end $$;

-- Set rows: every set the API returns names its exercise's equipment, which is what gives a
-- barbell lift its plate line, and a set stays one row however many records it earned. A
-- database without the library seed has no equipment on the two library rows, so they get
-- the library's value first. Expected: Ana's first workout is four barbell sets with 0, 3, 1
-- and 3 records; Ben's has barbell on the bench and nothing on his own Band Row; Ben gets no
-- rows for Ana's workout.
update public.exercises set equipment = 'barbell'
where id in ('Barbell_Bench_Press_-_Medium_Grip', 'Barbell_Squat') and equipment is null;
-- $1 workout_id, $2 the user who is asking
prepare set_rows(uuid, uuid) as
select s.id, s.exercise_id, e.name as exercise_name, e.equipment as exercise_equipment,
       s.weight_kg::float8 as weight_kg,
       s.reps, s.rpe::float8 as rpe, s.is_warmup, s.e1rm_kg::float8 as e1rm_kg, s.performed_at,
       coalesce(array_agg(r.kind order by r.kind) filter (where r.kind is not null), '{}') as records
from public.workout_sets s
join public.exercises e on e.id = s.exercise_id
left join public.personal_records r on r.set_id = s.id
where s.workout_id = $1 and s.user_id = $2
group by s.id, e.name, e.equipment
order by s.performed_at, s.id;
create temp table ana_sets as
  execute set_rows('a1a1a1a1-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
create temp table ben_sets as
  execute set_rows('b2b2b2b2-0000-4000-8000-000000000002', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
create temp table ben_asks_for_ana as
  execute set_rows('a1a1a1a1-0000-4000-8000-000000000001', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
select exercise_name, exercise_equipment, weight_kg, reps, records from ana_sets;
select exercise_name, exercise_equipment, weight_kg, reps, records from ben_sets;
do $$ declare got text; begin
  select string_agg(coalesce(exercise_equipment, 'none') || ':' || cardinality(records), ' ' order by performed_at, id)
    into got from ana_sets;
  if got is distinct from 'barbell:0 barbell:3 barbell:1 barbell:3' then
    raise exception 'set rows: expected barbell:0 barbell:3 barbell:1 barbell:3 for Ana, got %', coalesce(got, 'nothing');
  end if;
  select string_agg(exercise_name || ':' || coalesce(exercise_equipment, 'none'), ', ' order by performed_at, id)
    into got from ben_sets;
  if got is distinct from 'Barbell Bench Press - Medium Grip:barbell, Band Row:none' then
    raise exception 'set rows: expected barbell on the bench and none on Band Row for Ben, got %', coalesce(got, 'nothing');
  end if;
  if (select count(*) from ben_asks_for_ana) <> 0 then
    raise exception 'set rows: Ben can read Ana''s workout';
  end if;
end $$;
rollback;
