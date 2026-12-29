import type { Plant, Species } from "../data/schema";

/** Words that a record uses for a ban, a licence or a listing as a weed. */
const LAW =
  /\b(ban(s|ned)?|illegal\w*|not legal|prohibit\w*|noxious|invasive|invader|permits?|licen[cs]e\w*|restrict(s|ed)?|regulate[sd]?|injurious|unlawful)\b/i;

/** A single letter before the full stop is a short name, as in "V. nana". */
const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])(?<!\b[A-Za-z]\.)\s+/);

/** What the library knows about where an animal or plant may not be kept or sold. Empty when it knows nothing. */
export function lawOf(record: Species | Plant): string[] {
  const texts = "problems" in record ? [record.care, record.problems] : [record.care];
  return texts.flatMap((text) => {
    const sentences = sentencesOf(text);
    return sentences.flatMap((sentence, i) => {
      if (!LAW.test(sentence)) return [];
      // "Keeping them is banned" is about whatever the sentence before it names.
      return [/\bthem\b/.test(sentence) && i > 0 ? `${sentences[i - 1]} ${sentence}` : sentence];
    });
  });
}
