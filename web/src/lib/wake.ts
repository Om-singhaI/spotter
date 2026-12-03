import { useSyncExternalStore } from "react";

// The API host sleeps when it has had no traffic for a while and takes about a minute to
// wake. Until it does, whatever sits in front of it answers 502, 503 or 504, or hands back a
// web page where JSON was expected. None of those came from the API itself, so a read is
// simply asked again, and a notice tells the person why the screen is taking so long.

// How long a call may be pending before the notice shows.
export const SLOW_MS = 4000;
// The waits between tries. They add up to 99 seconds, a little more than the host needs.
export const WAITS_MS = [1000, 2000, 3000, 5000, 8000, ...Array<number>(8).fill(10_000)];
// A read is not asked again once this long has passed since its first try. The waits alone
// fit inside it, so it only cuts in when the tries themselves are slow to come back.
export const GIVE_UP_MS = 120_000;
// The host sleeps after fifteen quiet minutes. Past ten, assume it may have.
export const QUIET_MS = 10 * 60_000;

let waiting = 0;
const listeners = new Set<() => void>();

function change(by: number) {
  waiting += by;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// True while at least one call is slow or is being asked again.
export function useWaking(): boolean {
  return useSyncExternalStore(subscribe, () => waiting > 0);
}

// The API always answers in JSON, errors included. A 502, 503 or 504 in any other format, or
// a page of HTML, was written by the host or the proxy on its behalf.
function cameFromTheApi(res: Response): boolean {
  const type = res.headers.get("content-type") ?? "";
  if (type.includes("application/json")) return true;
  if (res.status === 502 || res.status === 503 || res.status === 504) return false;
  return !(res.ok && type.includes("text/html"));
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// When the API last answered anything, by this tab's clock. Zero until it has.
let lastAnswer = 0;

// A drop in replacement for fetch. Every call counts as waiting once it has been pending for
// SLOW_MS. Reads are also asked again until the API itself answers; writes are not, because
// a write that did reach the API must not be sent twice. Pass wakeUrl, a cheap read, so that
// a write after a long quiet spell can wake the host first.
export async function fetchAwake(
  input: string,
  init: RequestInit = {},
  wakeUrl?: string,
): Promise<Response> {
  const isRead = (init.method ?? "GET").toUpperCase() === "GET";
  // Vite's dev proxy answers 502 when the local API is not running. Nothing is waking then,
  // so in development the answer goes straight back and the page shows its error.
  const retries = import.meta.env.MODE === "development" ? 0 : WAITS_MS.length;
  const started = Date.now();
  let counted = false;
  const count = () => {
    if (counted) return;
    counted = true;
    change(1);
  };
  const slow = setTimeout(count, SLOW_MS);
  try {
    // Someone comes back to an open tab and taps a button: the write would be the call that
    // finds the host asleep, and it gets one try. Let a read take the wait instead.
    if (!isRead && wakeUrl && lastAnswer > 0 && started - lastAnswer > QUIET_MS) {
      await fetchAwake(wakeUrl).catch(() => undefined);
    }
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(input, init);
      const fromApi = cameFromTheApi(res);
      if (fromApi) lastAnswer = Date.now();
      const outOfTries = attempt >= retries || Date.now() - started >= GIVE_UP_MS;
      if (!isRead || fromApi || outOfTries) return res;
      count();
      await sleep(WAITS_MS[attempt]);
    }
  } finally {
    clearTimeout(slow);
    if (counted) change(-1);
  }
}
