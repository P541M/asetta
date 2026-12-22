/** Digits with one decimal separator at most: "12", "12.", "12,5", ".5". */
const DECIMAL = String.raw`\d+(?:[.,]\d*)?|[.,]\d+`;
const NUMBER = new RegExp(`^([+-]?(?:${DECIMAL}))\\s*%?$`);
const FRACTION = new RegExp(`^(${DECIMAL})\\s*/\\s*(${DECIMAL})$`);

const toNumber = (digits: string): number | null => {
  const value = Number(digits.replace(",", "."));
  return Number.isFinite(value) ? value : null;
};

/**
 * A field's text as a number, or null unless all of it is one: `parseFloat` would read "17/20" as
 * 17. A comma is a decimal point, since many languages write it so and their phone keypads offer
 * nothing else. A "%" after the number is fine, since every field here holds a percentage.
 */
export const parseNumberInput = (raw: string): number | null => {
  const match = NUMBER.exec(raw.trim());
  return match ? toNumber(match[1]) : null;
};

/**
 * A mark typed as a fraction ("17/20"), as a percentage with two decimals at most; null for any
 * other text and for a fraction over zero. Read it only once the field is left: "17/2" is a step
 * on the way to "17/20".
 */
export const parseFractionInput = (raw: string): number | null => {
  const match = FRACTION.exec(raw.trim());
  const earned = match && toNumber(match[1]);
  const total = match && toNumber(match[2]);
  if (earned === null || !total) return null;
  const percentage = (earned / total) * 100;
  return Number.isFinite(percentage) ? Number(percentage.toFixed(2)) : null;
};
