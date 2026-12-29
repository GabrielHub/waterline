/** Whole groups of three after a comma are thousands, as in "1,200" and "12,000.50". "0,186" is a decimal. */
const THOUSANDS = /^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/;

/** Accepts "7,5" as well as "7.5". Empty and half-typed text is NaN. */
export function parseNumber(text: string): number {
  const trimmed = text.trim();
  const cleaned = THOUSANDS.test(trimmed) ? trimmed.replaceAll(",", "") : trimmed.replace(",", ".");
  return /^-?(\d+\.?\d*|\.\d+)$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}
