import { calculatePlateLoad, type LoadedPlate } from "../lib/plates";
import type { PlateSettings } from "../lib/plateSettings";
import type { Unit } from "../lib/units";

type Props = {
  // the weight box as typed, in the lifter's unit
  weightInput: string;
  unit: Unit;
  settings: PlateSettings;
};

// What goes on one sleeve, heaviest first: "2 × 45 + 25 + 2.5".
function sleeve(plates: LoadedPlate[]): string {
  return plates.map((p) => (p.count > 1 ? `${p.count} × ${p.weight}` : `${p.weight}`)).join(" + ");
}

// The plates for the weight in the box, worked out as it is typed. It only reads the box and
// never changes it, so what gets logged is what the lifter entered. Every line keeps its
// height whether or not it has text, so the controls below do not move between keystrokes.
export default function BarbellPreview({ weightInput, unit, settings }: Props) {
  const bar = `${settings.barWeight} ${unit}`;
  const entered = weightInput.trim() !== "";
  const target = Number(weightInput);
  const load = entered ? calculatePlateLoad(target, settings) : null;

  let line: string;
  let note = "";
  if (!entered) {
    line = "Enter a weight to see the plates.";
  } else if (!load) {
    line =
      Number.isFinite(target) && target < settings.barWeight
        ? `Lighter than the ${bar} bar.`
        : "Cannot work out plates for that weight.";
  } else {
    line = load.platesPerSide.length > 0 ? sleeve(load.platesPerSide) : "No plates, just the bar.";
    if (load.difference !== 0) {
      const off = `${Math.abs(load.difference)} ${unit} ${load.difference > 0 ? "over" : "under"}`;
      note = `Nearest load is ${load.loadedWeight} ${unit}, ${off}.`;
    }
  }
  const plates = load !== null && load.platesPerSide.length > 0;

  return (
    <section aria-label="Plate calculator" className="mt-4">
      <p className="cap">Each side · {bar} bar</p>
      <p
        className={
          plates
            ? "num mt-1 min-h-6 text-base leading-6 font-medium break-words"
            : "sec mt-1 min-h-6 leading-6"
        }
      >
        {line}
      </p>
      <p className="sec min-h-5 text-warn">{note}</p>
    </section>
  );
}
