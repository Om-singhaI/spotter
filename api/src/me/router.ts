import { Router } from "express";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import { nameFor } from "./name.js";
import { ensureProfile, saveTimezone, sessionDays, updateWeightUnit } from "./repo.js";
import { weekStats } from "./weeks.js";

export const meRouter = Router();

meRouter.get("/me", requireUser, async (_req, res) => {
  const user = currentUser(res);
  const profile = await ensureProfile(user.id, nameFor(user));
  res.json({ ...profile, email: user.email });
});

const updateUnitsBody = z.object({ weight_unit: z.enum(["lb", "kg"]) }).strict();

meRouter.patch("/me", requireUser, async (req, res) => {
  const body = updateUnitsBody.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "bad weight unit" });
    return;
  }
  const user = currentUser(res);
  await ensureProfile(user.id, nameFor(user));
  const profile = await updateWeightUnit(user.id, body.data.weight_unit);
  res.json({ ...profile, email: user.email });
});

// An IANA zone name as a browser reports it: "America/Chicago", "America/Port-au-Prince",
// "America/Indiana/Indianapolis", "Etc/GMT+5" or plain "UTC". Offsets, abbreviations and
// made up names that end in a number ("+05:30", "EST", "Abc/Def5", "Etc/GMT+99") are kept
// out: Postgres would not refuse them, it would read each one as a fixed offset. Whether a
// name that passes exists is Postgres's call when it is saved.
const ZONE =
  /^(UTC|GMT|Etc\/GMT(?:0|\+(?:1[0-2]|\d)|-(?:1[0-4]|\d))?|[A-Za-z_]+(?:\/[A-Za-z_]+(?:-[A-Za-z_]+)*){1,2})$/;
const statsQuery = z.object({ tz: z.string().max(64).regex(ZONE).optional() });

// Sessions this week and the streak of weeks in a row with one, in the lifter's own zone.
meRouter.get("/me/stats", requireUser, async (req, res) => {
  const query = statsQuery.safeParse(req.query);
  if (!query.success) {
    res.status(400).json({ error: "bad time zone" });
    return;
  }
  const user = currentUser(res);
  // A name Postgres does not know is not stored; the zone already on the profile is used.
  if (query.data.tz) await saveTimezone(user.id, nameFor(user), query.data.tz);
  const { timezone, today, days } = await sessionDays(user.id);
  res.json({ timezone, ...weekStats(today, days) });
});
