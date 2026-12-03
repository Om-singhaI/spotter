import { describe, expect, it } from "vitest";
import { likePattern, searchWords } from "./repo.js";

describe("likePattern", () => {
  it("wraps the term in wildcards", () => {
    expect(likePattern("bench")).toBe("%bench%");
  });
  it("anchors to the start when asked", () => {
    expect(likePattern("bench", true)).toBe("bench%");
  });
  it("escapes the characters LIKE treats as wildcards", () => {
    expect(likePattern("100%_\\")).toBe("%100\\%\\_\\\\%");
  });
});

describe("searchWords", () => {
  it("splits a search on any run of spaces", () => {
    expect(searchWords("  bench   press\tmedium ")).toEqual(["bench", "press", "medium"]);
  });
  it("gives no words for an empty search, so nothing is filtered out", () => {
    expect(searchWords("")).toEqual([]);
    expect(searchWords("   ")).toEqual([]);
  });
});
