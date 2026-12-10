import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Stepper from "./Stepper";

function Weight({ start = "", step = 5, max }: { start?: string; step?: number; max?: number }) {
  const [value, setValue] = useState(start);
  return (
    <Stepper
      label="Weight (lb)"
      value={value}
      onChange={setValue}
      step={step}
      stepLabel={`${step} lb`}
      inputMode="decimal"
      max={max}
    />
  );
}

function Reps({ start = "" }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <Stepper
      label="Reps"
      value={value}
      onChange={setValue}
      step={1}
      stepLabel="1 rep"
      inputMode="numeric"
      inputStep="1"
      min={1}
      max={1000}
    />
  );
}

const input = () => screen.getByLabelText("Weight (lb)") as HTMLInputElement;
const plus = (label = "Plus 5 lb") => fireEvent.click(screen.getByRole("button", { name: label }));
const minus = (label = "Minus 5 lb") =>
  fireEvent.click(screen.getByRole("button", { name: label }));

describe("Stepper", () => {
  it("labels the input and nudges it up and down by the step", () => {
    render(<Weight start="135" />);
    expect(input().value).toBe("135");
    plus();
    expect(input().value).toBe("140");
    minus();
    minus();
    expect(input().value).toBe("130");
  });

  it("starts from zero when empty and never goes below the minimum", () => {
    render(<Weight />);
    minus();
    expect(input().value).toBe("0");
    plus();
    expect(input().value).toBe("5");
  });

  it("keeps decimal steps exact where plain float math would not", () => {
    // 66.6 - 5 is 61.599999999999994 in floating point
    render(<Weight start="66.6" />);
    minus();
    expect(input().value).toBe("61.6");
    plus();
    plus();
    expect(input().value).toBe("71.6");
  });

  it("steps kilograms by two and a half", () => {
    render(<Weight start="100" step={2.5} />);
    for (let i = 0; i < 3; i++) plus("Plus 2.5 lb");
    expect(input().value).toBe("107.5");
    minus("Minus 2.5 lb");
    expect(input().value).toBe("105");
  });

  it("respects a minimum that is not zero", () => {
    render(<Reps start="2" />);
    const reps = screen.getByLabelText("Reps") as HTMLInputElement;
    const less = screen.getByRole("button", { name: "Minus 1 rep" });
    fireEvent.click(less);
    expect(reps.value).toBe("1");
    fireEvent.click(less);
    expect(reps.value).toBe("1");
    fireEvent.change(reps, { target: { value: "" } });
    fireEvent.click(less);
    expect(reps.value).toBe("1");
  });

  it("tells a screen reader the new value after a nudge", () => {
    render(<Weight start="135" />);
    plus();
    expect(screen.getByText("Weight (lb) 140")).toHaveAttribute("aria-live", "polite");
  });

  it("drops the nudge announcement once a value is typed over it", () => {
    render(<Weight start="135" />);
    plus();
    fireEvent.change(screen.getByLabelText("Weight (lb)"), { target: { value: "225" } });
    expect(screen.queryByText("Weight (lb) 140")).toBeNull();
  });

  it("stops at the maximum", () => {
    render(<Weight start="998" max={1000} />);
    plus();
    expect(input().value).toBe("1000");
    plus();
    expect(input().value).toBe("1000");
  });

  it("still takes typing, and treats something that is not a number as zero when nudged", () => {
    render(<Weight start="135" />);
    fireEvent.change(input(), { target: { value: "142.5" } });
    expect(input().value).toBe("142.5");
    fireEvent.change(input(), { target: { value: "" } });
    plus();
    expect(input().value).toBe("5");
  });

  it("steps the type down for long values so they are not clipped", () => {
    render(<Weight start="45" />);
    expect(input().className).toContain("text-4xl");
    fireEvent.change(input(), { target: { value: "137.5" } });
    expect(input().className).toContain("text-[22px]");
  });
});
