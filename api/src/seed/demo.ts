// Gives one account six weeks of believable training history so the ghost row, records,
// and the progress chart have something to show. Intended for the demo account.
//   npm run seed:demo -- demo@example.com          (refuses if the account already has history)
//   npm run seed:demo -- demo@example.com --force  (wipes that account's workouts first)
// With --squad the account also gets a squad of four made up mates with histories of their
// own, so the leaderboard and the feed are alive before anyone joins. History the account
// already has is kept, the mates are rebuilt, and the squad and its code are reused, so it
// is safe to run again.
//   npm run seed:demo -- demo@example.com --squad            (the squad is named CS 537)
//   npm run seed:demo -- demo@example.com --squad="Leg Day"  (or pick the name)
//   npm run seed:demo -- --remove-mates                      (deletes the four mates, nothing else)
import type { TransactionSql } from "postgres";
import { sql } from "../db.js";
import { generateJoinCode } from "../squads/code.js";
import { createSquad } from "../squads/repo.js";
import { rebuildRecords } from "../workouts/repo.js";
import { toKg } from "../units.js";
import { historyStart, liftIds, mates, presenter, sessions, type Habit } from "./plan.js";

const args = process.argv.slice(2);
const mateIds = mates.map((m) => m.id);

if (args.length === 1 && args[0] === "--remove-mates") {
  // the cascade from auth.users takes their profiles, workouts, records and memberships
  try {
    const gone = await sql`
      delete from auth.users
      where id = any(${mateIds}) and email = any(${mates.map((m) => m.email)})
      returning id
    `;
    console.log(`removed ${gone.length} squad mates`);
  } catch (err) {
    console.error(
      `could not remove the squad mates, so nothing was changed: ${(err as Error).message}`,
    );
    process.exit(1);
  }
  await sql.end();
  process.exit(0);
}

const [email, ...flags] = args;
const force = flags.includes("--force");
const squadFlag = flags.find((f) => f === "--squad" || f.startsWith("--squad="));
if (!email || email.startsWith("--") || !flags.every((f) => f === "--force" || f === squadFlag)) {
  console.error("usage: npm run seed:demo -- <email> [--force] [--squad[=name]]");
  console.error("       npm run seed:demo -- --remove-mates");
  process.exit(1);
}
const squadName =
  squadFlag === undefined ? null : squadFlag.slice("--squad=".length).trim() || "CS 537";
if (squadName !== null && [...squadName].length > 60) {
  console.error("a squad name is 60 characters at most");
  process.exit(1);
}

const [user] = await sql<{ id: string }[]>`select id from auth.users where email = ${email}`;
if (!user) {
  console.error(`no account with email ${email}; sign up in the app first`);
  process.exit(1);
}
await sql`insert into public.profiles (id, display_name) values (${user.id}, ${email.split("@")[0]}) on conflict (id) do nothing`;

const [{ count }] = await sql<{ count: number }[]>`
  select count(*)::int as count from public.workouts where user_id = ${user.id} and finished_at is not null
`;
// with --squad, history that is already there stays and only the squad is added
const keep = count > 0 && !force;
if (keep && squadName === null) {
  console.error(`${email} already has ${count} finished workouts; pass --force to replace them`);
  process.exit(1);
}

// checked before --force wipes anything, so a missing lift cannot cost the account its history
const writing: Habit[] = [...(keep ? [] : [presenter]), ...(squadName === null ? [] : mates)];
const ids = [...new Set(writing.flatMap(liftIds))];
const found = await sql<{ id: string }[]>`select id from public.exercises where id = any(${ids})`;
const missing = ids.filter((id) => !found.some((f) => f.id === id));
if (missing.length > 0) {
  console.error(`missing exercises ${missing.join(", ")}: run npm run seed first`);
  process.exit(1);
}
if (force) {
  await sql`delete from public.workouts where user_id = ${user.id}`;
}

const now = new Date();
let workouts = 0;
let sets = 0;

async function writeHistory(tx: TransactionSql, userId: string, habit: Habit) {
  for (const session of sessions(habit, now)) {
    const [w] = await tx<{ id: string }[]>`
      insert into public.workouts (user_id, started_at, finished_at)
      values (${userId}, ${session.startedAt}, ${session.finishedAt}) returning id
    `;
    workouts++;
    const rows = session.sets.map((s) => ({
      workout_id: w.id,
      user_id: userId,
      exercise_id: s.exerciseId,
      weight_kg: toKg(s.weightLb, "lb"),
      reps: s.reps,
      performed_at: s.performedAt,
    }));
    await tx`insert into public.workout_sets ${tx(rows)}`;
    sets += rows.length;
  }
}

if (keep) {
  console.log(`kept the ${count} finished workouts ${email} already has`);
} else {
  // one transaction, so a failure part way leaves no half written history behind
  await sql.begin((tx) => writeHistory(tx, user.id, presenter));
  for (const id of liftIds(presenter)) {
    await rebuildRecords(user.id, id);
  }
  console.log(`seeded ${workouts} workouts and ${sets} sets for ${email}, records rebuilt`);
}

if (squadName !== null) {
  workouts = 0;
  sets = 0;
  try {
    // accounts, profiles and histories in one transaction: if the database refuses the
    // accounts, nothing of the mates is left behind
    await sql.begin(async (tx) => {
      // The hosted auth.users has many more columns than the local one, and its auth
      // service cannot read a user whose token columns are null. Fill the ones that exist.
      const accounts = mates.map((m) => ({
        id: m.id,
        instance_id: "00000000-0000-0000-0000-000000000000",
        aud: "authenticated",
        role: "authenticated",
        email: m.email,
        email_confirmed_at: historyStart(m, now),
        created_at: historyStart(m, now),
        updated_at: historyStart(m, now),
        raw_app_meta_data: tx.json({ provider: "email", providers: ["email"] }),
        raw_user_meta_data: tx.json({ display_name: m.name }),
        confirmation_token: "",
        recovery_token: "",
        email_change_token_new: "",
        email_change: "",
      }));
      const present = await tx<{ column_name: string }[]>`
        select column_name from information_schema.columns
        where table_schema = 'auth' and table_name = 'users'
      `;
      const wanted = Object.keys(accounts[0]) as (keyof (typeof accounts)[number])[];
      const columns = wanted.filter((c) => present.some((p) => p.column_name === c));
      await tx`insert into auth.users ${tx(accounts, columns)} on conflict do nothing`;
      // a row skipped for its address, not its id, means someone signed up with a mate's email
      const made = await tx<{ id: string; email: string }[]>`
        select id, email from auth.users where id = any(${mateIds})
      `;
      const taken = mates.filter((m) => !made.some((u) => u.id === m.id && u.email === m.email));
      if (taken.length > 0) {
        throw new Error(`another account already uses ${taken.map((m) => m.email).join(", ")}`);
      }
      const profiles = mates.map((m) => ({
        id: m.id,
        display_name: m.name,
        share_numbers: m.shareNumbers,
      }));
      await tx`
        insert into public.profiles ${tx(profiles)}
        on conflict (id) do update
        set display_name = excluded.display_name, share_numbers = excluded.share_numbers
      `;
      await tx`delete from public.workouts where user_id = any(${mateIds})`;
      for (const m of mates) await writeHistory(tx, m.id, m);
    });
  } catch (err) {
    console.error(
      `could not write the squad mates, so nothing of theirs was changed: ${(err as Error).message}`,
    );
    process.exit(1);
  }
  // The rest commits step by step, so a failure here leaves the mates in place with some of
  // their records or the squad missing. Running the command again finishes it.
  try {
    for (const m of mates) {
      for (const id of liftIds(m)) await rebuildRecords(m.id, id);
    }
    console.log(
      `seeded ${workouts} workouts and ${sets} sets for ${mates.length} squad mates, records rebuilt`,
    );

    let [squad] = await sql<{ id: string; join_code: string }[]>`
      select id, join_code from public.squads
      where created_by = ${user.id} and name = ${squadName}
      order by created_at limit 1
    `;
    // a fresh code can collide with another squad's, so draw again as the API does
    for (let attempt = 0; !squad && attempt < 5; attempt++) {
      const made = await createSquad(user.id, squadName, generateJoinCode());
      if (made) squad = made;
    }
    if (!squad) {
      console.error("no free join code after 5 tries; run the command again");
      process.exit(1);
    }
    const members = mates.map((m) => ({
      squad_id: squad.id,
      user_id: m.id,
      joined_at: historyStart(m, now),
    }));
    await sql`insert into public.squad_members ${sql(members)} on conflict do nothing`;
    console.log(`squad "${squadName}" is ready, join code ${squad.join_code}`);
  } catch (err) {
    console.error(
      `could not finish the squad (${(err as Error).message}); the mates were written but their records or the squad are incomplete, so run the same command again`,
    );
    process.exit(1);
  }
}
await sql.end();
