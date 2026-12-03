import { afterEach, describe, expect, it } from "vitest";
import { clearMisses, isBlocked, recordMiss, resetAttempts } from "./attempts.js";

const T0 = 1_700_000_000_000;

afterEach(resetAttempts);

describe("join attempts", () => {
  it("blocks after twenty misses inside the window and forgets after it", () => {
    for (let i = 0; i < 19; i++) recordMiss("u1", T0);
    expect(isBlocked("u1", T0)).toBe(false);
    recordMiss("u1", T0);
    expect(isBlocked("u1", T0)).toBe(true);
    expect(isBlocked("u2", T0)).toBe(false);
    expect(isBlocked("u1", T0 + 15 * 60 * 1000)).toBe(false);
  });

  it("a correct code clears the count", () => {
    for (let i = 0; i < 20; i++) recordMiss("u1", T0);
    clearMisses("u1");
    expect(isBlocked("u1", T0)).toBe(false);
  });
});
