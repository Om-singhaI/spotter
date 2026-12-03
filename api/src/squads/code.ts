import { randomInt } from "node:crypto";

// No O, 0, I or 1, so a code read aloud or off a phone screen is never ambiguous.
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 6;

export function generateJoinCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

// What a friend typed, as the database stores it: full width characters folded, spaces and
// dashes dropped, upper case. Null unless six letters or digits remain. The rule is the
// column's check, wider than the generator's alphabet, so a hand seeded code still joins.
export function normalizeJoinCode(input: string): string | null {
  const code = input.normalize("NFKC").replace(/[\s-]/g, "").toUpperCase();
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}
