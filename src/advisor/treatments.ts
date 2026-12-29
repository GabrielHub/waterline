import { words } from "../data/names";

/** Something people put in the water for the sake of an animal, or of the water itself. */
export interface Treatment {
  /** Copper and salt have records of their own. A product is a name that the library does not know. */
  kind: "copper" | "salt" | "medicine" | "product";
  /** As it was written: "melafix". */
  name: string;
}

/** "Is copper safe" may be about a pipe. Only a dose is a treatment. */
const COPPER =
  /\bcupramine\b|\bcopper (?:medic|treat|sul|dos)\w*|\b(?:us|add|dos|put|treat)\w* .*\bcopper\b(?! (?:tetra|corydora|pipe|wire|coin|ornament))/;
const SALT = /\b(?:(?:aquarium|table|epsom|sea|rock|cooking|plain) )?salts?\b(?! ?water)/;
const MEDICINE = new RegExp(
  "\\b(?:" +
    [
      "medicines?|medications?|medicated|meds|antibiotics?|(?:de)?wormers?|painkillers?",
      "methylene blue|malachite green|formalin|iodine|praziquantel|levamisole|metronidazole|fenbendazole",
      "melafix|pimafix|bettafix|paraguard|stress ?coat|stress ?guard|esha(?: \\w+)?|flourish|general cure|ich ?x",
    ].join("|") +
    ")\\b",
);

/** The words after "add", "put" or "use", up to the next small word. */
const PUT_IN =
  /\b(?:us(?:e|ing)|dos(?:e|ing)|put(?:ting)?|add(?:ing)?|pour(?:ing)?|treat(?:ing)?(?: \w+){0,3} with) ((?:(?!(?:in|into|on|with|for|to|while|around|together|now|today|so|and|if|when)\b)[a-z0-9-]+ ?)+)/;
/** "Is xyz safe for shrimp". */
const IS_SAFE =
  /^(?:is|are|will|does) ((?:[a-z0-9-]+ ){1,3})(?:safe|ok|okay|good|bad|harmful|toxic|poisonous|harm|hurt|kill)\b/;

/** What a question wants to put in the tank, or asks about by name: "aquarium salt", "6 neon tetras". */
export const objectOf = (text: string): string | null =>
  (PUT_IN.exec(text) ?? IS_SAFE.exec(text))?.[1].trim() || null;

/** The treatment in a question. `unknown` holds the words that nothing in the library explains. */
export function treatmentIn(text: string, unknown: readonly string[]): Treatment | null {
  const copper = COPPER.exec(text);
  if (copper) return { kind: "copper", name: copper[0] };
  const medicine = MEDICINE.exec(text);
  if (medicine) return { kind: "medicine", name: medicine[0] };
  const salt = SALT.exec(text);
  if (salt) return { kind: "salt", name: salt[0] };
  const object = objectOf(text);
  const strange =
    object !== null && words(object).some((w) => unknown.some((u) => words(u)[0] === w));
  return strange ? { kind: "product", name: object } : null;
}
