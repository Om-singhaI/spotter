# Spotter database

This is the team guide to the Spotter schema. Nearly all of the schema is one migration, supabase/migrations/20260928120000_init.sql, which runs clean on a fresh Supabase project; the later files in that folder each make one small change and say why at the top. Read it side by side with this page: the comments in the SQL say what each column is, this page says why it is there and shows the queries that matter most.

Stack: PostgreSQL 17 on Supabase, with login through Supabase Auth so users live in auth.users; an Express API in TypeScript that connects to Postgres with the project connection string (pooled DATABASE_URL, session mode on port 5432, postgres driver) as the postgres role, which owns every table and so bypasses row level security; and a React web app that talks only to the Express API and never queries Postgres directly.

Shape: seven tables, one trigger function (set_updated_at), two helper functions for row level security (is_squad_member and is_squad_mate), no views, no partitioning, no other triggers. Primary keys are uuids from gen_random_uuid() except exercises.id, which is text. Every time column is timestamptz. created_at defaults to now() everywhere; updated_at exists only on profiles, workouts, workout_sets and squads, the tables whose rows get edited, and the one trigger keeps it current. Only profiles references auth.users, so deleting the auth user cascades through profiles and removes everything the person owned.

## Tables

### profiles

One row per user, keyed by the same uuid as auth.users. The API upserts the row on the first authenticated request (insert on conflict do nothing), so there is no auth trigger to maintain. display_name is what squad mates see. weight_unit (kg or lb, default lb) is only the display preference; every stored weight is kilograms. timezone is an IANA zone name. The web app sends the browser's zone with GET /me/stats (the tz query parameter) and the API stores it here when it differs; streaks count sessions per local week, and a check constraint rejects an unknown zone name on write so a typo cannot break the streak query later. share_numbers (default false) is the privacy opt in: while it is false, squad mates can see that a record happened but never the weight or the reps.

### exercises

The seeded library and user owned custom exercises in one table. Library rows come from the public domain free exercise db JSON (seeded in a later issue) and keep its slug as the text primary key, because the seed already uses it and it reads well in URLs; their owner_id is null. A custom exercise has owner_id set and an id that defaults to a uuid rendered as text, which can never collide with a slug, so there is no second table. The array columns (primary_muscles, secondary_muscles, instructions, images) mirror the JSON; force, level and mechanic are checked against the dataset's values and category stays unchecked until the seed shows the real set. exercises_owner_idx is partial (owner_id is not null) and covers a user's custom list and the cascade from profiles. An exercise with history cannot be deleted, because workout_sets references it without cascade.

### workouts

One row per session. started_at defaults to now(); finished_at is null while the workout is in progress, and a finished workout is what streaks and the leaderboard count as a session. There is no title, no notes and no workout_exercises table: an exercise is in a workout when it has a set there. The unique constraint on (id, user_id) exists only as the target of the composite foreign key on workout_sets. workouts_user_started_idx (user_id, started_at desc) serves the history page, streaks, consistency and volume per workout.

### workout_sets

The hot table, one row per logged set. user_id is copied from the workout and kept honest by the composite foreign key (workout_id, user_id) to workouts (id, user_id), so the ghost row, the charts and the record check read one index and never join to find the owner, and the RLS policy is a single column compare. weight_kg is kilograms as numeric(7,3), zero allowed for bodyweight work; reps, the optional rpe and is_warmup are as logged. Warmup sets show in the ghost row but never count for records, charts or volume. e1rm_kg is a stored generated column, round(weight_kg * (1 + reps / 30.0), 3), so the Epley formula lives in one place and the integer division trap (30 instead of 30.0) cannot recur in copies of the query. A set of one rep is the exception: it is a one rep max already, so its e1rm_kg is the weight itself (migration 20261202120000_single_rep_estimate.sql).

performed_at is when the set happened. It orders the ghost row and the charts and is the hook for offline sync, where the client sends its own value and created_at stays server time. It defaults to clock_timestamp() rather than now() so rows written in one statement still get distinct ordered values. The API sends performed_at explicitly whenever it writes more than one set in a statement.

exercise_id references exercises without cascade but deferrable initially deferred. When an account is deleted, the cascade through the user's custom exercises can reach a set before the cascade through their workouts has removed it, and a plain check would fail right there; deferred, the check runs at commit, when both are gone. The API accepts an exercise_id on a set only when the row is a library row or a custom row owned by the same user; otherwise deleting the exercise owner's account would fail on the foreign key. Custom exercise names in the feed come from the API (service role or direct connection), not from RLS.

Indexes: workout_sets_user_exercise_performed_idx (user_id, exercise_id, performed_at desc) is the ghost row, per user exercise history for the charts, and the record check, everything shaped like this user, this exercise, newest first. workout_sets_workout_exercise_idx (workout_id, exercise_id, performed_at) loads one workout, reads the ghost workout's sets for one exercise and backs the cascade from workouts. The unique constraint on (id, user_id, exercise_id) is only the target of the composite foreign key from personal_records.

### personal_records

An append only log of record events. A row means this set was a record of this kind, where kind is max_weight (heaviest weight for the exercise), max_reps_at_weight (most reps at this set's exact weight_kg) or max_e1rm (best Epley estimate). No numbers live here. The set holds them, and only the owner can read the set, so squad mates see that a record happened and nothing more unless the owner turned on share_numbers and the API joins the numbers in. user_id and exercise_id are copied from the set and pinned to it by the composite foreign key (set_id, user_id, exercise_id) to workout_sets, backed by one extra unique index on workout_sets, so a record can never name the wrong user or exercise. achieved_at copies the set's performed_at so listings and the feed sort without a join. The unique constraint on (set_id, kind) makes the API's insert idempotent on retry. Records are detected by comparing the new set against the user's earlier non warmup sets, never against old record rows, so a stale or edited record can never hide a real one, and a recompute is delete then replay. personal_records_user_exercise_kind_idx (user_id, exercise_id, kind, achieved_at desc) is record lookup per user and exercise; personal_records_user_achieved_idx (user_id, achieved_at desc) is the per user listing and the squad feed.

### squads

A squad has a name, a creator and a six character join_code that friends type in. created_by becomes null if the creator's account is deleted, so the squad survives and the API can reassign it. Codes cannot be read or set from the browser. The API generates join codes from the alphabet ABCDEFGHJKLMNPQRSTUVWXYZ23456789 (no O, 0, I or 1 confusion) and retries the insert on collision; the column default, six characters of a uuid, is only a fallback that keeps the not null constraint satisfied. squads_join_code_key is the unique index the join lookup uses. When the owner leaves, the API hands the squad to its longest standing member, and when the last member leaves the squad and its code are deleted. After an account deletion the squad has no owner until the next time a member leaves, when the same handoff runs.

### squad_members

The roster: one row per (squad_id, user_id) with joined_at. There are no roles; the creator of the squad is its owner and everyone else is a member. The primary key covers the roster direction and squad_members_user_idx covers a user's squads. Both RLS helpers read this table.

## Units

Every weight is stored in kilograms as numeric(7,3), and profiles.weight_unit (default lb, because most users are in the US) is the display preference the API converts to at its boundary. One canonical column keeps every comparison, aggregate and the reps at weight bucket a plain numeric expression, where a value plus unit per row would push a conversion into every query and every index. Three decimals of kg keep any pound value a person types within 0.002 lb, so a weight shown to one decimal always comes back as typed (135 lb is stored as 61.235 kg and displays as 135.0). Compare weights only as stored kg, never as converted pounds. Convert on the way in with one shared helper, round(lb * 0.45359237, 3), and round output to the nearest 0.25 lb, so two entries of the same pound value store the same weight_kg and the reps at weight bucket matches.

## Row level security

Row level security is enabled on all seven tables and every policy is written to the authenticated role. Today the policies are dormant: the Express API connects as the postgres role, which owns the tables and bypasses row level security, so the API is the gate and scopes every query by the user id from the verified JWT. The policies exist so that a future web app talking to Postgres through the supabase js client with a user JWT is correct on day one. auth.uid() is wrapped in a scalar subquery in every policy so Postgres evaluates it once per query instead of once per row.

The model, table by table:

* profiles: read yourself and your squad mates (the leaderboard needs their names); insert and update only yourself; no delete, since accounts are deleted through auth.users.
* exercises: read library rows and your own custom rows; insert, update and delete only your own custom rows. When a feed entry names someone else's custom exercise, the API resolves the name.
* workouts and workout_sets: owner only for every command. The with check on workout_sets also requires exercise_id to be a library row or a custom row owned by the caller. Squad wide reads (leaderboard, feed) are the API's job because only it can hide numbers per share_numbers.
* personal_records: the owner and their squad mates read. There is no write policy on purpose: a client that could insert records could fake the feed.
* squads: members and the creator read; only the creator inserts, renames and deletes. A non member cannot look a squad up by code through a policy on purpose; joining goes through the API.
* squad_members: members read the roster; the creator may insert their own row when the squad is created; a member deletes their own row to leave and the creator may remove anyone. Everyone else joins by code through the API.

The two helpers, is_squad_member(squad) and is_squad_mate(user), are security definer with a pinned search_path, so a policy on squad_members can ask about membership without reading squad_members through its own policy, which Postgres rejects as infinite recursion. They reveal only the caller's own membership. If the browser ever talks to Postgres directly, join_squad, the leaderboard, the feed and record detection become security definer functions rather than wider policies.

### Grants

Supabase's default privileges hand anon, authenticated and service_role full access to every new table and function in public. Spotter has no logged out reads, so anon is revoked from every table and from the two helpers. Default privileges for anon are also revoked, so tables added in later migrations start with no anon access; they still need RLS enabled and their own policies. authenticated keeps select, insert, update and delete on every table, narrowed by the policies above, with one exception: on squads it has column level insert (name, created_by) and update (name) only, so a client can never write join_code and cannot probe for codes by writing one and reading the unique violation. service_role keeps everything, as Supabase expects, but the Express API does not use it.

## The queries

The API runs each of these as a prepared statement and the smoke test prepares them under the same names and runs the text below verbatim, so change a query here and in the API together.

### Ghost row

The inner query walks workout_sets_user_exercise_performed_idx from the newest set backward and stops at the first set that belongs to another workout; the outer query then reads that workout's sets for the exercise through workout_sets_workout_exercise_idx. Warmup sets are included, since the user wants to see the whole previous row. No rows means the exercise has never been done. The API converts weight_kg to the profile's weight_unit before it answers.

```sql
-- prepare ghost_row(uuid, text, uuid)
-- $1 user_id, $2 exercise_id, $3 the workout that is open right now
select s.id, s.weight_kg, s.reps, s.rpe, s.is_warmup, s.performed_at
from public.workout_sets s
where s.user_id = $1
  and s.exercise_id = $2
  and s.workout_id = (
    select p.workout_id
    from public.workout_sets p
    where p.user_id = $1
      and p.exercise_id = $2
      and p.workout_id <> $3
    order by p.performed_at desc
    limit 1
  )
order by s.performed_at, s.id;
```

### Record check

The API runs this in the same transaction right after it saves a set. n is the new set, b is the best of the user's earlier non warmup sets for the exercise (read through workout_sets_user_exercise_performed_idx) and k is the three kinds. The first non warmup set of an exercise counts as max_weight and max_e1rm. max_reps_at_weight needs an earlier non warmup set at that exact weight_kg, otherwise every new lighter weight would post a record. A warmup set matches nothing in n and inserts nothing. A bodyweight set (weight_kg of 0) can only earn max_reps_at_weight, since a heaviest weight or an estimate of zero means nothing. An estimate has to clear the old best by more than 0.003 kg: two sets that tie in pounds, such as 200 lb for 5 and 175 lb for 10, can store estimates a gram or two apart once each weight is rounded to kilograms, and a tie is not a record. On the half pound and quarter kilo grids a real gain is never stored less than 0.005 kg above the old best. on conflict makes a retry harmless, and the returned kinds are what the API shows the user and what the squad feed later reads. Deleting a set removes its records through the cascade. When a set is edited, or whenever a recompute is needed, delete the user's records for the exercise and replay this statement over their non warmup sets in performed_at order.

```sql
-- prepare record_check(uuid, text, uuid)
-- $1 user_id, $2 exercise_id, $3 the set that was just saved
with n as (
  select id, user_id, exercise_id, weight_kg, reps, e1rm_kg, performed_at
  from public.workout_sets
  where id = $3 and user_id = $1 and exercise_id = $2 and not is_warmup
),
b as (
  select
    max(s.weight_kg) as max_weight,
    max(s.e1rm_kg) as max_e1rm,
    max(s.reps) filter (where s.weight_kg = n.weight_kg) as reps_at_weight
  from public.workout_sets s, n
  where s.user_id = n.user_id
    and s.exercise_id = n.exercise_id
    and not s.is_warmup
    and s.performed_at < n.performed_at
),
k as (
  select unnest(array['max_weight', 'max_reps_at_weight', 'max_e1rm']) as kind
)
insert into public.personal_records (user_id, exercise_id, set_id, kind, achieved_at)
select n.user_id, n.exercise_id, n.id, k.kind, n.performed_at
from n, b, k
where (k.kind = 'max_weight' and n.weight_kg > 0 and (b.max_weight is null or n.weight_kg > b.max_weight))
   or (k.kind = 'max_e1rm' and n.weight_kg > 0 and (b.max_e1rm is null or n.e1rm_kg > b.max_e1rm + 0.003))
   or (k.kind = 'max_reps_at_weight' and n.reps > b.reps_at_weight)
on conflict (set_id, kind) do nothing
returning kind;
```

### Leaderboard

members is the roster with names, which is why squad mates may read each other's profiles, and it is empty unless the caller ($2) is in the squad, which is how the API answers 404 to everyone else. since is local midnight 27 days before the member's today in profiles.timezone, so the window is 28 calendar days on the member's own clock, never now() minus 28 days. Consistency is sessions: the member's finished workouts that have at least one set, each dated by its first set (the earliest performed_at), never by the Start or Finish tap, and counted when that first set falls in the window. A warmup counts as a set, an open workout is not a session until it is finished, and a finished workout with no sets is not one at all. Streaks count the same sessions, so the two can never disagree about whether someone showed up. Self improvement is records: the sets in the same window that earned a personal record of any kind, counted per set, so one set that beat three kinds is one record; it is the figure the roster shows for 7 days, and a record counts from the moment its set is saved, whether or not the workout is finished. last_session_at is the latest set of any finished workout, whatever the window, and only breaks ties. The statement never reads weight_kg, reps or e1rm_kg, so it cannot rank by absolute weight, by product rule never will, and has nothing for share_numbers to hide. Rows come back in roster order. The API ranks them in rankLeaderboard (api/src/squads/leaderboard.ts), where the unit tests can reach the rule: most sessions, then most records, then the most recent session with never trained last, then the longest standing member.

```sql
-- prepare leaderboard(uuid, uuid)
-- $1 squad_id, $2 the member who is asking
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
```

### Squad feed

What the squad has been doing: the sets that were records and the workouts that were finished, newest first. The squad page asks for it again every 12 seconds while its tab is in view, so it has to stay cheap. members is the roster, and its join on the caller's own membership row is the authorization check: for someone outside the squad, or for a squad that does not exist, it is empty and so is the answer. records reads personal_records through personal_records_user_achieved_idx and folds the kinds one set beat into one event. finished is the finished workouts that have at least one set, the same sessions streaks and the leaderboard count, timed by finished_at. A workout can be left finished with no sets when Finish and the delete of its last set overlap, and that one is no event. Each keeps the last 30 days and its newest N, and the last select merges the two and keeps the newest N of both. exercises is joined without an owner check, which is how a squad mate's custom exercise gets its name.

A set's numbers are read only for a member whose share_numbers is true, and the two number columns test it again, so a weight that is not shared never leaves the database. The finished part only asks whether a set exists and selects nothing from it. The caller's own rows follow the same rule, so everyone sees exactly what their squad mates see. No estimate is selected. An event's id is its set or its workout, never the personal_records row, because a recompute deletes and replays those rows. Nothing is hidden by join date, and a member who leaves takes their events along, because only current members are read.

Before this statement the API reads the caller's membership row and weight_unit, and answers 404 without one. It fingerprints each answer and replies 204 to a poll that already has it. There is no time cursor, because a deleted set, a recompute or a change of share_numbers alters events that a cursor would already have passed.

```sql
-- prepare squad_feed(uuid, uuid, int)
-- $1 squad_id, $2 the member who is asking, $3 how many events to return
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
```

### Streaks

GET /me/stats answers with the sessions in the current week and the streak of weeks in a row with at least one session. A session is a workout whose finished_at is not null and that has at least one set, the same thing the leaderboard counts. Warmup sets count toward having a set, and an open workout is not a session until Finish is tapped. A session happened at the time of its first set, min(workout_sets.performed_at), never started_at and never finished_at, so a workout left open and trained days later counts for the week it was trained. Its local day is (lifted_at at time zone profiles.timezone)::date, in the lifter's own zone, and today is (now() at time zone profiles.timezone)::date, the database clock. profiles.timezone is written only by this route, from the browser's tz, and is America/New_York until then. A week is Monday 00:00 through Sunday 24:00 in profiles.timezone. The streak is the weeks in a row with at least one session, counted back from this week when it has a session and otherwise from last week, so a week with no session yet does not break the streak until it is over, and it is 0 only when neither week has one. Only the current streak is counted and nothing is stored. The query only turns instants into local days, which leave the API as YYYY-MM-DD strings and never as Date objects. No SQL truncates to a week: the week math is weekStart and weekStats in api/src/me/weeks.ts, where the unit tests can reach it. The smoke test runs this text on a lifter in America/Chicago with sets either side of a Sunday midnight, and a unit test (api/src/me/repo.test.ts) fails when the API, this page and the smoke test stop holding the same text.

```sql
-- prepare session_days(uuid)
-- $1 user_id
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
```

## Diagram

```mermaid
erDiagram
    auth_users ||--o| profiles : "has"
    profiles ||--o{ exercises : "owns custom"
    profiles ||--o{ workouts : "logs"
    profiles ||--o{ workout_sets : "owns"
    workouts ||--o{ workout_sets : "contains"
    exercises ||--o{ workout_sets : "performed in"
    profiles ||--o{ personal_records : "holds"
    exercises ||--o{ personal_records : "for"
    workout_sets ||--o{ personal_records : "earns"
    profiles |o--o{ squads : "creates"
    squads ||--o{ squad_members : "has"
    profiles ||--o{ squad_members : "joins"

    auth_users {
        uuid id PK "Supabase Auth"
    }
    profiles {
        uuid id PK, FK "same uuid as auth.users, cascade"
        text display_name
        text weight_unit "kg or lb, default lb, display only"
        text timezone "IANA name, default America/New_York"
        boolean share_numbers "default false"
        timestamptz created_at
        timestamptz updated_at
    }
    exercises {
        text id PK "library slug, or uuid text for custom"
        uuid owner_id FK "null for library rows"
        text name
        text force "push, pull, static or null"
        text level "beginner, intermediate, expert"
        text mechanic "compound, isolation or null"
        text equipment
        text_array primary_muscles
        text_array secondary_muscles
        text_array instructions
        text category
        text_array images
        timestamptz created_at
    }
    workouts {
        uuid id PK
        uuid user_id FK
        timestamptz started_at
        timestamptz finished_at "null while in progress"
        timestamptz created_at
        timestamptz updated_at
    }
    workout_sets {
        uuid id PK
        uuid workout_id FK "composite with user_id to workouts"
        uuid user_id FK "copied from the workout"
        text exercise_id FK "deferrable initially deferred"
        numeric weight_kg "kilograms, numeric 7 3"
        integer reps
        numeric rpe "optional, 1 to 10"
        boolean is_warmup "default false"
        numeric e1rm_kg "stored generated, Epley"
        timestamptz performed_at "default clock_timestamp"
        timestamptz created_at
        timestamptz updated_at
    }
    personal_records {
        uuid id PK
        uuid user_id FK "pinned to the set"
        text exercise_id FK "pinned to the set"
        uuid set_id FK "composite to workout_sets, cascade"
        text kind "max_weight, max_reps_at_weight, max_e1rm"
        timestamptz achieved_at "copy of the set performed_at"
        timestamptz created_at
    }
    squads {
        uuid id PK
        text name
        text join_code UK "six characters, set by the API"
        uuid created_by FK "null once the creator is deleted"
        timestamptz created_at
        timestamptz updated_at
    }
    squad_members {
        uuid squad_id PK, FK
        uuid user_id PK, FK
        timestamptz joined_at
    }
```
