import { Router } from "express";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import { nameFor } from "../me/name.js";
import { ensureProfile } from "../me/repo.js";
import { clearMisses, isBlocked, recordMiss } from "./attempts.js";
import { generateJoinCode, normalizeJoinCode } from "./code.js";
import { LEADERBOARD_DAYS, rankLeaderboard } from "./leaderboard.js";
import * as repo from "./repo.js";

export const squadsRouter = Router();

const idParam = z.object({ id: z.uuid() });
const newSquad = z.object({ name: z.string().trim().min(1).max(60) });
const joinBody = z.object({ code: z.string().max(40) });

// How many fresh codes to try before giving up. With 32^6 codes a second miss is already
// astronomically unlikely, so hitting this means something else is wrong.
const CODE_ATTEMPTS = 5;

squadsRouter.get("/squads", requireUser, async (_req, res) => {
  res.json({ squads: await repo.listSquads(currentUser(res).id) });
});

squadsRouter.post("/squads", requireUser, async (req, res) => {
  const body = newSquad.safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "bad squad name", issues: body.error.issues });
    return;
  }
  const user = currentUser(res);
  // squads.created_by and the membership row point at profiles
  await ensureProfile(user.id, nameFor(user));
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const squad = await repo.createSquad(user.id, body.data.name, generateJoinCode());
    if (squad) {
      res.status(201).json({ squad });
      return;
    }
  }
  throw new Error(`no free join code after ${CODE_ATTEMPTS} tries`);
});

// Declared before any future POST /squads/:id so "join" is never read as an id.
squadsRouter.post("/squads/join", requireUser, async (req, res) => {
  const body = joinBody.safeParse(req.body);
  const code = body.success ? normalizeJoinCode(body.data.code) : null;
  if (!code) {
    res.status(400).json({ error: "bad join code" });
    return;
  }
  const user = currentUser(res);
  if (isBlocked(user.id)) {
    res.status(429).json({ error: "too many wrong codes, try again in a few minutes" });
    return;
  }
  // the membership row points at profiles, so the profile must exist before the insert
  await ensureProfile(user.id, nameFor(user));
  const result = await repo.joinByCode(user.id, code);
  if (!result) {
    recordMiss(user.id);
    res.status(404).json({ error: "no squad with that code" });
    return;
  }
  // a code for a squad the person is already in proves nothing new, so it clears nothing
  if (result.joined) clearMisses(user.id);
  res
    .status(result.joined ? 201 : 200)
    .json({ squad: { id: result.id, name: result.name }, joined: result.joined });
});

squadsRouter.get("/squads/:id", requireUser, async (req, res) => {
  const params = idParam.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "bad squad id" });
    return;
  }
  const detail = await repo.squadDetail(currentUser(res).id, params.data.id);
  if (!detail) {
    res.status(404).json({ error: "no squad with that id" });
    return;
  }
  res.json(detail);
});

// Not a member reads the same as no such squad, as it does for the roster. The repo hands
// back counts in roster order and the ranking rule lives in rankLeaderboard.
squadsRouter.get("/squads/:id/leaderboard", requireUser, async (req, res) => {
  const params = idParam.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "bad squad id" });
    return;
  }
  const rows = await repo.leaderboardRows(currentUser(res).id, params.data.id);
  if (!rows) {
    res.status(404).json({ error: "no squad with that id" });
    return;
  }
  res.json({ window_days: LEADERBOARD_DAYS, entries: rankLeaderboard(rows) });
});

squadsRouter.delete("/squads/:id/members/me", requireUser, async (req, res) => {
  const params = idParam.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "bad squad id" });
    return;
  }
  const left = await repo.leaveSquad(currentUser(res).id, params.data.id);
  res.status(left ? 204 : 404).end();
});
