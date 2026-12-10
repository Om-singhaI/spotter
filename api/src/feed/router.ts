import { createHash } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { currentUser, requireUser } from "../auth/middleware.js";
import * as repo from "./repo.js";

export const feedRouter = Router();

const idParam = z.object({ id: z.uuid() });

// A fingerprint of the whole answer. The squad page asks again every few seconds and sends
// back the version it already has, so an unchanged feed costs a 204 with no body. It covers
// every field, so numbers that appear or disappear with share_numbers count as a change. A
// time cursor would not do: a deleted set takes its record away, a recompute can hand a
// record to an older set, and a set becomes visible at commit, after its own timestamp.
export function feedVersion(feed: repo.SquadFeed): string {
  return createHash("sha256").update(JSON.stringify(feed)).digest("base64url").slice(0, 16);
}

feedRouter.get("/squads/:id/feed", requireUser, async (req, res) => {
  const params = idParam.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "bad squad id" });
    return;
  }
  const feed = await repo.squadFeed(currentUser(res).id, params.data.id);
  // the same words as the roster, so not a member and no such squad read alike
  if (!feed) {
    res.status(404).json({ error: "no squad with that id" });
    return;
  }
  const version = feedVersion(feed);
  // anything that is not the current version, garbage included, gets the full answer
  if (req.query.since === version) {
    res.status(204).end();
    return;
  }
  res.json({ version, ...feed });
});
