/** A first sentence shorter than this, such as "Scrub and rinse.", leaves out what matters. */
const ENOUGH = 45;

/** The beginning of a longer instruction: its first sentence, and the one after it when that says little. */
export function firstSteps(text: string): string {
  const [first = "", second] = text.split(/(?<=[.?])\s+(?=\p{Lu})/u);
  return first.length < ENOUGH && second ? `${first} ${second}` : first;
}
