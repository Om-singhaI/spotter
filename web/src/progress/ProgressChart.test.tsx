import { cloneElement, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import ProgressChart from "./ProgressChart";

// jsdom has no layout, so the chart is handed a size instead of measuring one.
vi.mock("recharts", async (original) => {
  const real = await original<typeof import("recharts")>();
  type Sized = ReactElement<{ width: number; height: number }>;
  return {
    ...real,
    ResponsiveContainer: ({ children }: { children: Sized }) =>
      cloneElement(children, { width: 600, height: 240 }),
  };
});

const point = (id: string, at: string, e1rm: number, top: number) => ({
  workout_id: id,
  started_at: at,
  best_e1rm_kg: e1rm,
  top_weight_kg: top,
  volume_kg: top * 15,
  sets: 3,
  in_progress: false,
});

function tooltipAt(container: HTMLElement, x: number) {
  act(() => {
    fireEvent.mouseMove(container.querySelector(".recharts-wrapper")!, {
      clientX: x,
      clientY: 100,
    });
    vi.runOnlyPendingTimers();
  });
  return container.querySelector(".recharts-tooltip-wrapper")?.textContent ?? "";
}

describe("ProgressChart", () => {
  afterEach(() => {
    // Unmount before the real clock comes back. Taken down under real timers, the chart's
    // store leaves a 100 ms timeout behind that calls cancelAnimationFrame, and when that
    // fires after jsdom is gone the whole run fails with every test passing.
    cleanup();
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("gives two sessions on one day their own numbers", () => {
    vi.useFakeTimers();
    const { container } = render(
      <ProgressChart
        unit="lb"
        points={[
          point("w1", "2026-10-01T15:00:00Z", 95, 70),
          // minutes apart, so they share a printed date in every time zone; 78.199 kg is
          // 172.4 lb
          point("w2", "2026-10-08T14:05:00Z", 100, 78.199),
          point("w3", "2026-10-08T14:10:00Z", 110, 90.718),
        ]}
      />,
    );
    act(() => {
      vi.runAllTimers();
    });
    const dots = [...container.querySelectorAll(".recharts-line-dot")].map((dot) =>
      Number(dot.getAttribute("cx")),
    );
    expect(dots).toHaveLength(3);
    const first = tooltipAt(container, dots[1]);
    expect(first).toContain("220.5 lb");
    // the top set is the weight lifted, not rounded to a plate
    expect(first).toContain("172.4 lb");
    const second = tooltipAt(container, dots[2]);
    expect(second).toContain("242.5 lb");
    expect(second).toContain("200 lb");
    // the label and the axis show dates, not the raw times the points are keyed by
    expect(second).not.toContain("2026-10-08T");
    const dates = container.querySelector(".recharts-xAxis-tick-labels")?.textContent ?? "";
    expect(dates).toContain("Oct");
    expect(dates).not.toContain("2026-10-");
  });

  it("keeps whole numbers on the weight axis when the lines are almost level", () => {
    vi.useFakeTimers();
    // 107.5 kg singles: the top set is 236.997 lb and the estimate reads 237 lb
    const { container } = render(
      <ProgressChart
        unit="lb"
        points={[
          point("w1", "2026-10-01T15:00:00Z", 107.5, 107.5),
          point("w2", "2026-10-08T15:00:00Z", 107.5, 107.5),
        ]}
      />,
    );
    act(() => {
      vi.runAllTimers();
    });
    const labels = [...container.querySelectorAll(".recharts-yAxis-tick-labels text")].map(
      (label) => label.textContent ?? "",
    );
    expect(labels.length).toBeGreaterThan(1);
    expect(labels.filter((label) => !/^\d+$/.test(label))).toEqual([]);
  });
});
