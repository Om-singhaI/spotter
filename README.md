# Spotter

The gym log that remembers your last set and brings your friends.

## What it is

Most people track their lifts in the Notes app or not at all, so they forget last week's numbers, can't see progress, and quit. Spotter opens every exercise with your last session sitting there as a ghost row to beat, calls personal records the moment they happen, and lets you form a squad with friends. The squad leaderboard ranks people by showing up and by beating their own numbers, never by who lifts the most, so a beginner can win.

## What it does

- Sign up and log in with an email address.
- Search a library of exercises, each with a photo and the muscles it works.
- Log a workout set by set. Last time's sets sit above today's as a ghost row, and the weight starts where you left off.
- See a record called out the moment a set beats your heaviest weight, your most reps at a weight, or your best estimated one rep max.
- Follow each lift on a chart of estimated one rep max.
- Look back through past workouts with the volume, the sets, and the records of each one.
- Read the plates for each side of the bar under the weight on barbell lifts, in pounds or kilograms. The unit is a switch on the Account page.
- See this week's sessions and your streak of weeks on Home.
- Create a squad or join one with a six character code. The squad page has a feed of records and finished workouts that refreshes every 12 seconds, a leaderboard for the last four weeks, and the member list.
- The leaderboard ranks by finished workouts, then by records, and never by weight. The feed shows a weight only for a profile marked as sharing its numbers, and the app has no switch for that yet.

Planned and not built: spots on feed items, privacy controls per stat, the installable app, Google sign in, and offline logging.

## Team

Om Singhal. Jacob Heffelmire was on the team until December 9 and wrote the first versions of the plate calculator and the workout history.

## Stack

| Area | Tools |
| --- | --- |
| Front end | React, Vite, TypeScript, Tailwind CSS, Recharts |
| Back end | Node, Express, TypeScript, Zod |
| Database | PostgreSQL on Supabase, which also handles auth |
| Testing | Vitest, Testing Library, Supertest, coverage reported in GitHub Actions |
| Hosting | Vercel (web), Render (API), Supabase (database) |
| Exercise data | [free exercise database](https://github.com/yuhonas/free-exercise-db), public domain |

## Sprints

Five sprints of two weeks, as planned in September. The workout history, the plate calculator, streaks, the squad feed, and the leaderboard were finished in the first half of December.

| Sprint | Dates | Goal |
| --- | --- | --- |
| 1 | Sep 21 to Oct 4 | Foundation: repo, CI, login, schema, exercise seed, live hello world |
| 2 | Oct 5 to Oct 18 | Logging: workouts, sets, the ghost row, history |
| 3 | Oct 19 to Nov 1 | Progress: records, one rep max, charts, streaks, plate calculator. Midterm demo. |
| 4 | Nov 2 to Nov 15 | Squads: friends, live feed, spots, leaderboard, privacy |
| 5 | Nov 16 to Nov 29 | Polish: offline stretch goal, testing push, rehearsal. Final demo in December. |

## Weekly plan

Sprints are two weeks because the course asks for that, but the plan was to ship something every week. Every card on the board has a Week, and the This week view shows what is due.

| Week | Dates | What ships |
| --- | --- | --- |
| 1 | Sep 21 to 27 | Repo scaffold, CI, database schema, team setup |
| 2 | Sep 28 to Oct 4 | Live hello world, login, exercise library |
| 3 | Oct 5 to 11 | Start a workout, add exercises from the library |
| 4 | Oct 12 to 18 | Log sets with the ghost row, history, installable app shell |
| 5 | Oct 19 to 25 | Record detection, one rep max, progress charts |
| 6 | Oct 26 to Nov 1 | Streaks, plate calculator, midterm demo |
| 7 | Nov 2 to 8 | Friends, squads, live feed |
| 8 | Nov 9 to 15 | Spots, leaderboard, privacy controls |
| 9 | Nov 16 to 22 | Testing push, offline logging stretch goal |
| 10 | Nov 23 to 29 | Seed data, phone testing, rehearsal, packaged submission |

## Database

PostgreSQL on Supabase. The schema lives in `supabase/migrations/` and is explained in [docs/database.md](docs/database.md), which also has the diagram, the units decision, the row level security model, and the SQL for the queries that matter most.

To run it locally you need Docker and the Supabase CLI:

```bash
supabase start
supabase db reset --local
```

The first command starts Postgres on port 54342 and the API gateway with auth on port 54341; studio, storage, realtime, and the rest stay switched off in `supabase/config.toml`. Auth signs tokens with a local key that the API verifies through the JWKS endpoint, the same way a hosted project works. The second wipes that database and applies every migration in order. Local ports are in the 5434x range so they do not clash with another project's stack.

There is a smoke test that loads fake data, asserts the core queries return the right answers, and checks that row level security hides other people's sets from a signed in user and everything from anonymous requests:

```bash
psql "postgresql://postgres:postgres@127.0.0.1:54342/postgres" -v ON_ERROR_STOP=1 -f supabase/smoke.sql
```

Run it after every schema change. It fails loudly if a query stops returning what the docs promise.

## Testing

`npm test` runs more than 350 tests, and CI runs them with coverage on every pull request. Line coverage is 91 percent.

- Unit tests cover the arithmetic: estimated one rep max, unit conversion, plates, weeks and streaks, squad codes, and the leaderboard ranking.
- Route tests call the API through Supertest with the database layer mocked.
- Page tests render the web app with Testing Library against a mocked API.

CI has no database, so the SQL is checked by the smoke test above, and a few tests hold the SQL the API sends to the text in `docs/database.md` and `supabase/smoke.sql`.

## Hosted project

Production is three free services: the database and sign in on Supabase, the API on Render, and the web app on Vercel. Set them up in that order, because each one needs a value from the one before.

| What | URL |
| --- | --- |
| Web app | https://spotter-theta-wine.vercel.app |
| API | https://spotter-api-kvaa.onrender.com |

### 1. Supabase

1. Create a project in the East US (Ohio) region and keep the database password. A password of letters and digits needs no encoding inside a URL.
2. Apply the schema from the repo root. The dry run lists what would be applied; read it before the real push, which asks you to confirm. `--linked` means the hosted project on CLI 2 and CLI 3 alike. Without it, CLI 3 pushes to the local database.

   ```bash
   supabase login
   supabase link --project-ref <ref>
   supabase db push --linked --dry-run
   supabase db push --linked
   ```

3. Authentication, Sign In / Providers, Email: turn Confirm email off. The built in mail service sends two messages an hour and only to members of the organization, so with confirmation on nobody outside the team can sign up. The cost is that an address is never checked.
4. Connect: copy the Session pooler string, the one on port 5432. The direct string is IPv6 only and Render cannot reach it. The transaction pooler on port 6543 is not safe with the postgres.js driver, which pipelines queries.
5. Settings, API Keys: copy the project URL and the publishable key.
6. Open `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json`. It should list a key. An empty list means the project still signs with the legacy secret, and the API then needs `SUPABASE_JWT_SECRET` as well: copy it from Settings, JWT Keys and add it by hand on the Render service's Environment page.
7. Load the exercise library from a laptop:

   ```bash
   DATABASE_URL='<session pooler string>' SUPABASE_URL='https://<ref>.supabase.co' npm run seed
   ```

### 2. Render

1. If the Supabase project is not in Ohio, change `region` in `render.yaml` first. It cannot be changed after the service exists.
2. New, Blueprint, pick this repository. `render.yaml` describes the service and asks for two values: `DATABASE_URL` (the session pooler string) and `SUPABASE_URL` (`https://<ref>.supabase.co`). Paste the database string with care: two wrong passwords in a row get the address banned by Supabase for half an hour. The API encrypts the connection to any database that is not on localhost.
3. When the deploy is live, `https://<service>.onrender.com/health` answers `{"ok":true}`, and `/exercises?q=squat` proves the database connection.

### 3. Vercel

1. In `web/vercel.json`, the `/api` rewrite has to point at the host Render gave the service, which is `spotter-api-kvaa.onrender.com` for this project. For a new Render service, put its host there and merge that. Never guess the host: a wrong one sends people's sign in tokens to someone else's server.
2. Import the repository with Root Directory `web`. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key) for Production and Preview. Install, build, and output settings come from `web/vercel.json`. The import screen has no Node.js setting, so after the first deployment set Settings, Build and Deployment, Node.js Version to 24.x and redeploy.
3. `https://<vercel app>/api/health` should answer the same JSON as the Render URL. If it answers the app's HTML, the rewrite is missing or sits below the catch all. A 502 that says `DNS_HOSTNAME_NOT_FOUND` means the host in `web/vercel.json` does not exist.
4. Back in Supabase, Authentication, URL Configuration: set Site URL to the Vercel URL and add `https://<vercel app>/**` to Redirect URLs.

### Demo data

Sign up in the app as the presenter first, then from a laptop:

```bash
DATABASE_URL='<session pooler string>' SUPABASE_URL='https://<ref>.supabase.co' npm run seed:demo -- you@example.com --squad
```

This gives the account six weeks of history if it has none, adds four made up squad mates with histories of their own, puts everyone in a squad named CS 537, and prints its join code. Run it again any time, for example the morning of the demo: history the account already has is kept, the mates are rebuilt so their last sessions are fresh, and the squad and its code stay the same. `--squad="Another name"` picks the squad's name, and `--force` replaces the account's own workouts.

Do not leave that squad as the presenter while the mates are in it: it would pass to one of them, and the next run would make a second squad with a new code.

When the demo is over, delete the four mates. The presenter's history, the squad, and everyone who joined it stay.

```bash
DATABASE_URL='<session pooler string>' SUPABASE_URL='https://<ref>.supabase.co' npm run seed:demo -- --remove-mates
```

### Living with the free plans

- The API sleeps after fifteen minutes without traffic and takes about a minute to wake. The web app asks again while that happens and shows a "Waking the server" notice. A few minutes before a demo, open `https://<vercel app>/api/health` and wait for the JSON. Opening the home page signed out may not call the API at all.
- Pushes to `main` deploy both sides: Render when something under `api/` or the root manifests changed, Vercel when something under `web/` or at the root changed. Do not merge during a demo.
- Sign ups are limited per IP address to a burst of 30, refilled at 30 every five minutes, and a class on one Wi-Fi network shares one address. Raise the limit under Authentication, Rate Limits before a demo. The burst stays at 30, so a few people may have to tap again.
- Supabase pauses a free project after a week without activity. Resume it from the dashboard.

## How we work

- Every user story is an issue on the [project board](https://github.com/users/Om-singhaI/projects/1). Every sprint is a milestone.
- Branch from `main`, open a pull request, then merge. Nothing goes straight to `main`.
- CI runs lint, Prettier, type checks, and tests with coverage on every pull request and on `main`. A pull request cannot merge until it is green.
- While the team had two people, a teammate reviewed every pull request before it merged. Since December 9 the pull requests have been merged without a second review, and each one says so.

## Getting started

You need Node 22 or newer, Docker Desktop, and the [Supabase CLI](https://supabase.com/docs/guides/local-development). Then, from a fresh clone:

```bash
npm install
supabase start
supabase db reset --local
cp api/.env.example api/.env
cp web/.env.example web/.env
npm run seed
npm run dev
```

In order: install both packages, start a local Postgres in Docker (Postgres on 54342 plus the API gateway and auth on 54341; studio, storage, and realtime stay off in `supabase/config.toml`, and the 5434x ports never clash with another project), apply every migration to it, point the API and the web app at it, load the exercise library, and start both apps. Sign up with any email: the local stack skips email confirmation. The seed is safe to run again.

The web app is at http://localhost:5173 and the API is at http://localhost:3000. In development the web app proxies `/api/*` to the API, so `http://localhost:5173/api/health` reaches the API's `/health`.

The repo is an npm workspace with two packages:

| Folder | What it is | Dev command |
| --- | --- | --- |
| `web/` | React app built with Vite, TypeScript, and Tailwind | `npm run dev -w web` |
| `api/` | Express API in TypeScript, with Zod for validation | `npm run dev -w api` |

Scripts that run from the repo root:

| Command | What it does |
| --- | --- |
| `npm run dev` | Start web and api together |
| `npm run lint` | ESLint over both packages |
| `npm run format` | Prettier, writes changes |
| `npm run format:check` | Prettier, check only (what CI runs) |
| `npm run typecheck` | TypeScript in both packages |
| `npm run test` | Vitest across both packages |
| `npm run test:coverage` | Same, with a coverage report |
| `npm run build` | Production builds for both packages |

The API reads `PORT` from the environment and falls back to 3000.

## Credits

The exercise library comes from [free exercise db](https://github.com/yuhonas/free-exercise-db) by yuhonas, released into the public domain under the Unlicense. The seed and the exercise photos are pinned to commit `f00c92c7dcf1` of that repository, so bumping it is a deliberate change.
