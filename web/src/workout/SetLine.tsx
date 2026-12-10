import { formatLifted, type Unit } from "../lib/units";
import { recordLabels, type WorkoutSet } from "./types";

// One line of the ledger: the set number, what was lifted, then its marks on the right.
// Shared by the workout screen and the history page so a set reads the same in both.
export const rowGrid = "grid grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-x-2";

export function SetIndex({ n }: { n: number }) {
  return <span className="num text-[13px] leading-5 text-muted">{n}</span>;
}

// A logged weight is shown exactly as it was lifted, never rounded like a derived figure.
export function SetText({ set, unit }: { set: WorkoutSet; unit: Unit }) {
  return (
    <span className="num text-base leading-5 font-medium">
      {formatLifted(set.weight_kg, unit)} × {set.reps}
    </span>
  );
}

export function SetMarks({ set, faded }: { set: WorkoutSet; faded?: boolean }) {
  return (
    <>
      {set.is_warmup && <span className="tag">warmup</span>}
      {set.records.length > 0 && (
        <span title={recordLabels(set.records)} className={`pr ${faded ? "is-past" : ""}`}>
          PR<span className="sr-only">: {recordLabels(set.records)}</span>
        </span>
      )}
    </>
  );
}
