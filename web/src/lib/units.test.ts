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
  it("estimates a one rep max the way the database does", () => {
    expect(estimateOneRepMaxKg(61.235, 8)).toBe(77.564);
    expect(estimateOneRepMaxKg(61.235, 15)).toBe(91.853);
  });
  it("counts a single as the weight lifted", () => {
    expect(estimateOneRepMaxKg(102.058, 1)).toBe(102.058);
    expect(estimateOneRepMaxKg(100, 2)).toBe(106.667);
  });
});
