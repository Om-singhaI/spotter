export type Unit = "kg" | "lb";

const KG_PER_LB = 0.45359237;

// The API stores kilograms. Figures the app works out itself (an estimated max, a session's
// volume) are shown in the user's unit and rounded the way a plate loaded bar reads: pounds
// to the nearest 0.5, kilograms to the nearest 0.25.
export function fromKg(kg: number, unit: Unit): number {
  if (unit === "lb") return Math.round((kg / KG_PER_LB) * 2) / 2;
  return Math.round(kg * 4) / 4;
}

export function formatWeight(kg: number, unit: Unit): string {
  return `${fromKg(kg, unit)} ${unit}`;
}

// A weight somebody logged is shown as they typed it: pounds to two decimals, kilograms to
// three. Rounding it like a bar would turn 172.4 lb into 172.5, and sending that back
// stores a heavier lift than the one that happened. This value converts back to exactly
// the stored kilograms, so a prefilled box relogs the same weight.
export function liftedFromKg(kg: number, unit: Unit): number {
  if (unit === "lb") return Math.round((kg / KG_PER_LB) * 100) / 100;
  return Math.round(kg * 1000) / 1000;
}

export function formatLifted(kg: number, unit: Unit): string {
  return `${liftedFromKg(kg, unit)} ${unit}`;
}

// Epley estimate, rounded like the API and the database. A single is its own one rep max.
export function estimateOneRepMaxKg(weightKg: number, reps: number): number {
  // Work in whole grams so a tie like 91.8525 is exact, then round half away from zero
  // like Postgres does; plain float math lands just under the tie and rounds down.
  const grams = Math.round(weightKg * 1000);
  if (reps === 1) return grams / 1000;
  return Math.round((grams * (30 + reps)) / 30) / 1000;
}
