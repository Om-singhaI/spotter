import { describe, expect, it } from "vitest";
import { CODE_ALPHABET, generateJoinCode, normalizeJoinCode } from "./code.js";

describe("generateJoinCode", () => {
  it("draws six characters from the unambiguous alphabet, almost never repeating", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const code = generateJoinCode();
      expect(code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
      codes.add(code);
    }
    expect(codes.size).toBeGreaterThan(1990);
    expect(CODE_ALPHABET).not.toMatch(/[O0I1]/);
  });
});

describe("normalizeJoinCode", () => {
  it("folds what a friend typed into the stored form", () => {
    expect(normalizeJoinCode(" abc-234 ")).toBe("ABC234");
    expect(normalizeJoinCode("abc 234")).toBe("ABC234");
    expect(normalizeJoinCode("ＡＢＣ２３４")).toBe("ABC234");
    // a hand seeded code may use letters outside the generator's alphabet
    expect(normalizeJoinCode("spot42")).toBe("SPOT42");
  });

  it("rejects anything that is not six letters or digits", () => {
    expect(normalizeJoinCode("ABC23")).toBeNull();
    expect(normalizeJoinCode("ABC2345")).toBeNull();
    expect(normalizeJoinCode("AB*234")).toBeNull();
    expect(normalizeJoinCode("")).toBeNull();
  });
});
