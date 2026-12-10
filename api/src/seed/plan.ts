// The demo histories as plain data and date arithmetic. The clock is passed in, so the same
// "now" always plans the same sessions and nothing is ever dated in the future.

export type Lift = { id: string; startLb: number; stepLb: number; reps: number };

export type Habit = {
  // local hour the person trains at
  hour: number;
  // weeks run 0 to 5, oldest first; someone who started late or skipped one says so here
  firstWeek?: number;
  missedWeek?: number;
  // day is counted from the start of each week, and the history starts six weeks before now
  split: { day: number; lifts: Lift[] }[];
};

export type Mate = Habit & { id: string; email: string; name: string; shareNumbers: boolean };

export type PlannedSet = { exerciseId: string; weightLb: number; reps: number; performedAt: Date };
export type PlannedSession = { startedAt: Date; finishedAt: Date; sets: PlannedSet[] };

export const WEEKS = 6;
const DAY_MS = 86400000;

// A three day split over six weeks, with a bit of weekly progress and a bad day or two.
export const presenter: Habit = {
  hour: 18,
  split: [
    {
      day: 0,
      lifts: [
        { id: "Barbell_Squat", startLb: 135, stepLb: 5, reps: 5 },
        { id: "Barbell_Bench_Press_-_Medium_Grip", startLb: 95, stepLb: 5, reps: 5 },
      ],
    },
    {
      day: 2,
      lifts: [
        { id: "Barbell_Deadlift", startLb: 185, stepLb: 10, reps: 5 },
        { id: "Bent_Over_Barbell_Row", startLb: 95, stepLb: 5, reps: 8 },
      ],
    },
    {
      day: 4,
      lifts: [
        { id: "Barbell_Squat", startLb: 135, stepLb: 5, reps: 5 },
        { id: "Barbell_Shoulder_Press", startLb: 65, stepLb: 2.5, reps: 5 },
      ],
    },
  ],
};

// The made up squad mates. Nobody signs in as them, and .invalid can never receive mail.
// They train only on days 2 to 6 of a week. Days 0 and 1 of the third week fall 28 and 27
// days ago, right where the leaderboard's window opens, and a session there would count or
// not depending on the hour and the time zone. Day 6 of the last week is yesterday.
// Weights are loads a 45 lb bar can carry: steps of 5 lb.
export const mates: Mate[] = [
  {
    // four times a week: 16 sessions in the last 28 days
    id: "5eed0000-0000-4000-8000-000000000001",
    email: "maya@spotter-demo.invalid",
    name: "Maya",
    shareNumbers: true,
    hour: 7,
    split: [
      {
        day: 2,
        lifts: [
          { id: "Barbell_Squat", startLb: 185, stepLb: 5, reps: 5 },
          { id: "Romanian_Deadlift", startLb: 155, stepLb: 5, reps: 8 },
        ],
      },
      {
        day: 3,
        lifts: [
          { id: "Barbell_Bench_Press_-_Medium_Grip", startLb: 115, stepLb: 5, reps: 5 },
          { id: "Bent_Over_Barbell_Row", startLb: 105, stepLb: 5, reps: 8 },
        ],
      },
      {
        day: 5,
        lifts: [
          { id: "Barbell_Deadlift", startLb: 225, stepLb: 10, reps: 5 },
          { id: "Front_Barbell_Squat", startLb: 135, stepLb: 5, reps: 5 },
        ],
      },
      {
        day: 6,
        lifts: [
          { id: "Barbell_Incline_Bench_Press_-_Medium_Grip", startLb: 95, stepLb: 5, reps: 8 },
          { id: "Barbell_Hip_Thrust", startLb: 185, stepLb: 10, reps: 8 },
        ],
      },
    ],
  },
  {
    // three times a week with one week missed: 9 sessions
    id: "5eed0000-0000-4000-8000-000000000002",
    email: "diego@spotter-demo.invalid",
    name: "Diego",
    shareNumbers: false,
    hour: 17,
    missedWeek: 2,
    split: [
      {
        day: 2,
        lifts: [
          { id: "Barbell_Squat", startLb: 225, stepLb: 10, reps: 5 },
          { id: "Barbell_Curl", startLb: 65, stepLb: 5, reps: 8 },
        ],
      },
      {
        day: 4,
        lifts: [
          { id: "Barbell_Bench_Press_-_Medium_Grip", startLb: 165, stepLb: 5, reps: 5 },
          { id: "Bent_Over_Barbell_Row", startLb: 135, stepLb: 5, reps: 8 },
        ],
      },
      {
        day: 6,
        lifts: [
          { id: "Barbell_Deadlift", startLb: 275, stepLb: 10, reps: 5 },
          { id: "Close-Grip_Barbell_Bench_Press", startLb: 135, stepLb: 5, reps: 8 },
        ],
      },
    ],
  },
  {
    // started two weeks ago and comes three times a week: 6 sessions
    id: "5eed0000-0000-4000-8000-000000000003",
    email: "sam@spotter-demo.invalid",
    name: "Sam",
    shareNumbers: false,
    hour: 20,
    firstWeek: 4,
    split: [
      {
        day: 2,
        lifts: [
          { id: "Barbell_Squat", startLb: 95, stepLb: 10, reps: 5 },
          { id: "Barbell_Bench_Press_-_Medium_Grip", startLb: 65, stepLb: 5, reps: 5 },
        ],
      },
      {
        day: 4,
        lifts: [
          { id: "Barbell_Deadlift", startLb: 135, stepLb: 10, reps: 5 },
          { id: "Bent_Over_Barbell_Row", startLb: 65, stepLb: 5, reps: 8 },
        ],
      },
      {
        day: 5,
        lifts: [
          { id: "Barbell_Squat", startLb: 95, stepLb: 10, reps: 5 },
          { id: "Barbell_Shoulder_Press", startLb: 45, stepLb: 5, reps: 5 },
        ],
      },
    ],
  },
  {
    // once a week: 4 sessions
    id: "5eed0000-0000-4000-8000-000000000004",
    email: "priya@spotter-demo.invalid",
    name: "Priya",
    shareNumbers: true,
    hour: 12,
    split: [
      {
        day: 5,
        lifts: [
          { id: "Sumo_Deadlift", startLb: 135, stepLb: 10, reps: 5 },
          { id: "Barbell_Hip_Thrust", startLb: 115, stepLb: 10, reps: 8 },
        ],
      },
    ],
  },
];

export function liftIds(habit: Habit): string[] {
  return [...new Set(habit.split.flatMap((s) => s.lifts.map((l) => l.id)))];
}

// Six weeks before now, at the person's hour. Also when a squad mate joined.
export function historyStart(habit: Habit, now: Date): Date {
  const start = new Date(now);
  start.setDate(start.getDate() - WEEKS * 7);
  start.setHours(habit.hour, 0, 0, 0);
  return start;
}

// Every session of the six weeks that has finished by now, oldest first: three sets of
// each lift, a small step up every week, and an extra rep on the last set.
export function sessions(habit: Habit, now: Date): PlannedSession[] {
  const start = historyStart(habit, now);
  const first = habit.firstWeek ?? 0;
  const planned: PlannedSession[] = [];
  for (let week = first; week < WEEKS; week++) {
    if (week === habit.missedWeek) continue;
    for (const session of habit.split) {
      const at = new Date(start.getTime() + (week * 7 + session.day) * DAY_MS);
      const finished = new Date(at.getTime() + 55 * 60000);
      if (finished > now) continue;
      const sets: PlannedSet[] = [];
      let minute = 2;
      for (const lift of session.lifts) {
        const slump = week === 3 ? -1 : 0; // one flat week keeps the chart honest
        const weightLb = lift.startLb + lift.stepLb * Math.max(0, week - first + slump);
        for (let n = 0; n < 3; n++) {
          sets.push({
            exerciseId: lift.id,
            weightLb,
            reps: n === 2 ? lift.reps + 1 : lift.reps,
            performedAt: new Date(at.getTime() + minute * 60000),
          });
          minute += 3;
        }
      }
      planned.push({ startedAt: at, finishedAt: finished, sets });
    }
  }
  return planned;
}
