import type { Plant, Species } from "../data/schema";

/** What somebody wants from an animal or plant they have not chosen yet. */
export interface Wishes {
  level?: Species["levels"][number];
  /** A colour word, or "any" for colourful. */
  colour?: string;
  /** Lively when true, calm when false. */
  lively?: boolean;
  /** Eats algae. */
  algae?: boolean;
  /** Eats snails. */
  snails?: boolean;
  cheap?: boolean;
  easy?: boolean;
  size?: "small" | "large";
  schooling?: boolean;
  centrepiece?: boolean;
  shrimpSafe?: boolean;
  kind?: Species["kind"];
  placement?: Plant["placement"][number];
  form?: Plant["form"];
  lowLight?: boolean;
  fast?: boolean;
  /** Breeds readily at home. */
  breeds?: boolean;
  /** Lives without a heater. */
  unheated?: boolean;
  /** A plant that fish leave alone. */
  tough?: boolean;
  /** The most to spend, in dollars. */
  maxUsd?: number;
}

/** The first pattern that fits gives the value. */
type Table<T> = readonly (readonly [RegExp, T])[];
const pick = <T>(text: string, table: Table<T>): T | undefined =>
  table.find(([pattern]) => pattern.test(text))?.[1];

const LEVEL: Table<Species["levels"][number]> = [
  [/\bbottom\b|\bclean ?up crew\b/, "bottom"],
  [/\btop\b(?! up)|\bsurface\b|\bupper\b/, "top"],
  [/\bmid(dle|water)?\b/, "mid"],
];
const COLOUR: Table<string> = [
  [/\bred\b/, "red"],
  [/\borange\b/, "orange"],
  [/\byellow\b|\bgold(en)?\b/, "yellow"],
  [/\bgreen\b/, "green"],
  [/\bblue\b/, "blue"],
  [/\b(purple|violet|pink)\b/, "purple"],
  [/\bblack\b/, "black"],
  [/\b(white|silver)\b/, "white"],
  [/\bcolourful\b|\bbright\b|\b(more|some) colour\b|\bvibrant\b/, "any"],
];
const LIVELY: Table<boolean> = [
  [/\b(active|lively|busy|energetic|movement|playful)\b/, true],
  [/\b(calm|peaceful|slow|relax\w*|gentle|quiet|chill)\b/, false],
];
const SIZE: Table<"small" | "large"> = [
  [/\b(small|tiny|nano|little|smallest)\b/, "small"],
  [/\b(big|large|bigger|largest)\b(?! enough)/, "large"],
];
const PLACEMENT: Table<Plant["placement"][number]> = [
  [/\bcarpet|\bforeground\b|\bfront\b|\bground cover\b/, "foreground"],
  [/\bbackground\b|\bback of\b|\btall\b|\bbehind\b/, "background"],
  [/\bfloating\b|\bfloaters?\b/, "floating"],
  [/\bmidground\b|\bmiddle\b/, "midground"],
  [/\b(on|attach|tie|glue)\b.*\b(driftwood|wood|rock|stone)s?\b|\bepiphyt/, "hardscape"],
];
const FORM: Table<Plant["form"]> = [
  [/\bcarpet/, "carpet"],
  [/\bmoss(es)?\b/, "moss"],
  [/\bstem plants?\b/, "stem"],
];

/** "Under $20", "less than 15 dollars". */
const LIMIT =
  /\b(?:under|below|less than|up to|within|max(?:imum)?|no more than) (?:\$ ?(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?) ?(?:\$|dollars?|usd|bucks))/;

export function wishesIn(text: string): Wishes {
  const says = (pattern: RegExp): boolean => pattern.test(text);
  const snails = says(/\b(eats?|controls?|get rid of|kills?|hunts?)\b.*\bsnails?\b/);
  const shrimpSafe = says(
    /\bshrimp safe\b|\bsafe (with|for) (my |the )?shrimp|\bwith (my )?shrimp/,
  );
  let kind: Species["kind"] | undefined;
  if (says(/\bsnails?\b/) && !snails) kind = "snail";
  else if (says(/\bshrimps?\b/) && !shrimpSafe) kind = "shrimp";
  else if (says(/\bfish\b/)) kind = "fish";

  const limit = LIMIT.exec(text);
  const wishes: Wishes = {
    level: pick(text, LEVEL),
    colour: pick(text, COLOUR),
    lively: pick(text, LIVELY),
    size: pick(text, SIZE),
    placement: pick(text, PLACEMENT),
    form: pick(text, FORM),
    kind,
    algae: says(/\balgae\b|\bclean ?up crew\b|\bclean(s|ing)? the (glass|tank)\b/) || undefined,
    snails: snails || undefined,
    cheap: says(/\bcheap|\bbudget\b|\binexpensive\b|\baffordable\b|\$\d/) || undefined,
    easy:
      says(
        /\b(easy|easiest|hardy|hardiest|beginners?|starter|newbie|low maintenance|unkillable|simple)\b|\bfirst (ever )?(fish|pets?|animals?)\b/,
      ) || undefined,
    schooling: says(/\b(school|shoal)(s|ing|ers?)?\b/) || undefined,
    centrepiece: says(/\bcentrepiece\b|\bshow ?piece\b|\bmain fish\b|\bstand ?out\b/) || undefined,
    shrimpSafe: shrimpSafe || undefined,
    lowLight: says(/\blow ?-?(light|tech)\b|\b(no|without) co2\b|\bdim\b/) || undefined,
    breeds: says(/\bbreed(s|ing|ers?)?\b/) || undefined,
    unheated:
      says(
        /\b(without|no) (a )?heat(er|ing)\b|\bunheated\b|\bcold ?water\b|\broom temperature\b/,
      ) || undefined,
    fast: says(/\bfast ?-?grow|\bgrows? (fast|quick)|\bnitrates?\b|\bnutrients?\b/) || undefined,
    tough:
      says(
        /\bplants?\b.*\b(not|dont|doesnt|wont|never|cant) (eat|nibble|destroy|uproot|dig)|\bplants?\b.*\b(goldfish|cichlid|fish) ?-?proof\b/,
      ) || undefined,
    maxUsd: limit ? Number(limit[1] ?? limit[2]) : undefined,
  };
  return wishes;
}
