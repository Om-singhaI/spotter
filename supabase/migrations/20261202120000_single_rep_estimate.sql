-- A set of one rep is a one rep max, so its estimate is the weight that was lifted. Plain
-- Epley put it a thirtieth higher: 225 lb for one read as an estimated 232.5 lb.
-- A generated column's expression cannot be changed in place on every Postgres version
-- Supabase runs, so the column is dropped and added back. Nothing else depends on it.
alter table public.workout_sets
  drop column e1rm_kg,
  add column e1rm_kg numeric(9,3) generated always as (
    case when reps = 1 then weight_kg else round(weight_kg * (1 + reps / 30.0), 3) end
  ) stored;

-- The estimates of singles just changed, so the max_e1rm events are replayed with the
-- API's rule: a working set with weight on the bar earns one when it clears every earlier
-- working set of that lift by more than rounding noise (E1RM_NOISE_KG in
-- api/src/workouts/repo.ts). The other two kinds do not read the estimate and are kept.
delete from public.personal_records where kind = 'max_e1rm';

insert into public.personal_records (user_id, exercise_id, set_id, kind, achieved_at)
select n.user_id, n.exercise_id, n.id, 'max_e1rm', n.performed_at
from public.workout_sets n
where not n.is_warmup
  and n.weight_kg > 0
  and not exists (
    select 1
    from public.workout_sets s
    where s.user_id = n.user_id
      and s.exercise_id = n.exercise_id
      and not s.is_warmup
      and s.performed_at < n.performed_at
      and s.e1rm_kg >= n.e1rm_kg - 0.003
  );
