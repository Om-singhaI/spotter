import { describe, expect, it } from "vitest";
import { estimateOneRepMaxKg, formatLifted, formatWeight, fromKg, liftedFromKg } from "./units";

describe("units", () => {
  it("shows stored kilograms back as the pounds that were typed", () => {
    expect(fromKg(61.235, "lb")).toBe(135);
    expect(fromKg(102.058, "lb")).toBe(225);
  });
  it("rounds kilograms to the nearest quarter", () => {
    expect(fromKg(62.4, "kg")).toBe(62.5);
    expect(formatWeight(100, "kg")).toBe("100 kg");
  });
  it("shows a logged weight as it was typed, on or off the plate grid", () => {
    // 172.4 lb is stored as 78.199 kg and 21.25 lb as 9.639 kg
    expect(liftedFromKg(78.199, "lb")).toBe(172.4);
    expect(liftedFromKg(9.639, "lb")).toBe(21.25);
    expect(liftedFromKg(61.235, "lb")).toBe(135);
    expect(liftedFromKg(15.9, "kg")).toBe(15.9);
    expect(formatLifted(102.058, "lb")).toBe("225 lb");
    // the plate rounding used for estimates would have said 172.5 and 21.5
    expect(fromKg(78.199, "lb")).toBe(172.5);
  });
  it("gives back a weight that stores the same kilograms again", () => {
    const toKg = (lb: number) => Math.round(lb * 0.45359237 * 1000) / 1000;
    for (let hundredths = 1; hundredths <= 100_000; hundredths += 7) {
      const typed = hundredths / 100;
      expect(liftedFromKg(toKg(typed), "lb")).toBe(typed);
    }
  });
  it("uses a third decimal when two would relog a different weight", () => {
    // typed as 99.208 lb, or logged as 45 kg before a switch to pounds
    expect(liftedFromKg(45, "lb")).toBe(99.208);
    expect(liftedFromKg(78.22, "lb")).toBe(172.446);
    expect(liftedFromKg(102.115, "lb")).toBe(225.125);
    expect(formatLifted(100, "lb")).toBe("220.462 lb");
    expect(liftedFromKg(100, "kg")).toBe(100);
  });
  // every gram up to the 2000 kg the API accepts; given its own limit because two million
  // conversions can pass five seconds on a busy machine
  it("refills every weight the API accepts as the same grams", () => {
    // the API's own sum, on the text the weight box would send
    const toGrams = (lb: number) => Math.round(lb * 0.45359237 * 1000);
    const changed: number[] = [];
    let longest = 0;
    for (let grams = 0; grams <= 2_000_000; grams++) {
      const refill = String(liftedFromKg(grams / 1000, "lb"));
      if (toGrams(Number(refill)) !== grams) changed.push(grams);
      const point = refill.indexOf(".");
      if (point !== -1) longest = Math.max(longest, refill.length - point - 1);
    }
    // a count and the first few, so a failure does not print two million numbers
    expect({ count: changed.length, first: changed.slice(0, 5) }).toEqual({ count: 0, first: [] });
    expect(longest).toBe(3);
  }, 30_000);
  it("estimates a one rep max the way the database does", () => {
    expect(estimateOneRepMaxKg(61.235, 8)).toBe(77.564);
    expect(estimateOneRepMaxKg(61.235, 15)).toBe(91.853);
  });
  it("counts a single as the weight lifted", () => {
    expect(estimateOneRepMaxKg(102.058, 1)).toBe(102.058);
    expect(estimateOneRepMaxKg(100, 2)).toBe(106.667);
  });
});
