import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fromKg, liftedFromKg, type Unit } from "../lib/units";
import type { ProgressPoint } from "./types";

type Props = { points: ProgressPoint[]; unit: Unit };

// Paper palette from index.css; chart props take raw values, not classes.
const tick = { fill: "#6f685d", fontSize: 11, fontFamily: "IBM Plex Mono" };

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });

// Best estimated one rep max and top set per session, in the user's unit. The table
// under the chart is the text alternative, so the SVG itself is presented as an image.
// The lines are drawn at once, with no sweep: a log shows what happened, and an animated
// line can stall half drawn when the tab is in the background.
export default function ProgressChart({ points, unit }: Props) {
  // Keyed by the session's own start time. Keyed by the printed date, two sessions on one
  // day shared a label and the tooltip showed the first one's numbers for both.
  const data = points.map((p) => ({
    at: p.started_at,
    estimate: fromKg(p.best_e1rm_kg, unit),
    top: liftedFromKg(p.top_weight_kg, unit),
  }));
  return (
    <div
      className="h-60 w-full"
      role="img"
      aria-label="Estimated one rep max and top set weight over time"
    >
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 8, right: 8, bottom: 4, left: -16 }}
          accessibilityLayer={false}
        >
          <CartesianGrid stroke="#d9d1c4" vertical={false} />
          <XAxis
            dataKey="at"
            tickFormatter={shortDate}
            tick={tick}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          {/* whole numbers only: two nearly level lines would otherwise print 236.99775 */}
          <YAxis
            tick={tick}
            tickLine={false}
            axisLine={false}
            domain={["auto", "auto"]}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              background: "#f7f3ec",
              border: "1px solid #1b1916",
              borderRadius: 6,
              fontSize: 12,
              color: "#1b1916",
            }}
            labelStyle={{ color: "#4f4a43" }}
            labelFormatter={(at) => shortDate(String(at))}
            formatter={(value) => `${value} ${unit}`}
          />
          <Legend
            iconType="plainline"
            wrapperStyle={{ fontSize: 12, color: "#4f4a43" }}
            labelStyle={{ color: "#4f4a43" }}
          />
          <Line
            name="Est. 1RM"
            type="monotone"
            dataKey="estimate"
            stroke="#1b1916"
            strokeWidth={2.25}
            dot={{ r: 3, fill: "#f7f3ec", stroke: "#1b1916", strokeWidth: 1.5 }}
            isAnimationActive={false}
          />
          <Line
            name="Top set"
            type="monotone"
            dataKey="top"
            stroke="#6f685d"
            strokeWidth={1.5}
            dot={false}
            strokeDasharray="4 3"
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
