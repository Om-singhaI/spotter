import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";

type Props = {
  // the visible label, also the input's accessible name
  label: string;
  value: string;
  onChange: (value: string) => void;
  // how far one tap moves the value, and how to say it: "5 lb", "1 rep"
  step: number;
  stepLabel: string;
  min?: number;
  max?: number;
  inputMode: "decimal" | "numeric";
  // the input's step attribute: "any" for weights, "1" for counts
  inputStep?: string;
};

// A big number on a ruled line with a minus and a plus beside it: tap to nudge, or tap the
// number and type. Built for a thumb between sets.
export default function Stepper({
  label,
  value,
  onChange,
  step,
  stepLabel,
  min = 0,
  max,
  inputMode,
  inputStep = "any",
}: Props) {
  const id = useId();
  // what a screen reader hears after a nudge, since focus stays on the button
  const [said, setSaid] = useState("");

  function bump(direction: 1 | -1) {
    const current = Number(value);
    const base = value.trim() !== "" && Number.isFinite(current) ? current : 0;
    // thousandths, so 2.5 kg steps never drift into 7.499999
    let next = Math.round((base + direction * step) * 1000) / 1000;
    if (next < min) next = min;
    if (max !== undefined && next > max) next = max;
    onChange(String(next));
    setSaid(`${label} ${next}`);
  }

  // Two 44 px buttons leave room for about three big digits on a phone, so longer values
  // (137.5, 1000) step the type down instead of being clipped.
  const size =
    value.length <= 3
      ? "text-4xl"
      : value.length === 4
        ? "text-[28px]"
        : value.length === 5
          ? "text-[22px]"
          : "text-lg";
  // The ladder is the cap. On a phone narrower than the design width the number also
  // shrinks to the room it really has: the stepper's own width minus the two buttons and
  // their gaps (96 px), at 0.6em per mono character.
  const cap = value.length <= 3 ? 36 : value.length === 4 ? 28 : value.length === 5 ? 22 : 18;
  const fontSize = `min(${cap}px, calc((100cqw - 96px) / ${Math.max(value.length, 2) * 0.6}))`;

  return (
    <div className="@container">
      <label htmlFor={id} className="cap block">
        {label}
      </label>
      <div className="mt-1.5 flex items-center justify-between gap-1 border-b border-ink pb-2 focus-within:shadow-[0_1px_0_var(--color-ink)]">
        <button
          type="button"
          onClick={() => bump(-1)}
          aria-label={`Minus ${stepLabel}`}
          className="stepper-btn"
        >
          <Minus size={18} strokeWidth={2} aria-hidden="true" />
        </button>
        <input
          id={id}
          type="number"
          inputMode={inputMode}
          min={min}
          max={max}
          step={inputStep}
          value={value}
          onChange={(e) => {
            // typing replaces whatever the last nudge announced
            setSaid("");
            onChange(e.target.value);
          }}
          required
          style={{ fontSize }}
          className={`stepper-input num w-full min-w-0 bg-transparent text-center leading-[44px] font-medium tracking-[-0.03em] text-ink ${size}`}
        />
        <button
          type="button"
          onClick={() => bump(1)}
          aria-label={`Plus ${stepLabel}`}
          className="stepper-btn"
        >
          <Plus size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>
      <span className="sr-only" aria-live="polite">
        {said}
      </span>
    </div>
  );
}
