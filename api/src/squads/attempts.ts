// A small brake on guessing join codes: after too many misses in a window, a user's joins
// answer 429 until the window passes. Process local on purpose; it only has to make a
// scripted guess at 32^6 codes slower than the API is worth running against, and a
// restart simply forgives everyone.
const WINDOW_MS = 15 * 60 * 1000;
const MAX_MISSES = 20;

type Bucket = { windowStart: number; misses: number };
const buckets = new Map<string, Bucket>();

function bucketFor(userId: string, now: number): Bucket {
  const b = buckets.get(userId);
  if (b && now - b.windowStart < WINDOW_MS) return b;
  const fresh = { windowStart: now, misses: 0 };
  buckets.set(userId, fresh);
  return fresh;
}

export function isBlocked(userId: string, now = Date.now()): boolean {
  return bucketFor(userId, now).misses >= MAX_MISSES;
}

export function recordMiss(userId: string, now = Date.now()): void {
  bucketFor(userId, now).misses += 1;
}

export function clearMisses(userId: string): void {
  buckets.delete(userId);
}

// for tests
export function resetAttempts(): void {
  buckets.clear();
}
