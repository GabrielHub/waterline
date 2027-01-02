import type { Kb } from "../data/kb";
import { terms, words } from "../data/names";
import { shoppingList } from "../domain/shopping";
import type { TankDesign } from "../domain/types";
import { growsUnderWater } from "../domain/planting";
import { METRIC } from "../domain/units";
import { sizesInDigits } from "./language";
import { keptOf, membersOf } from "./mentions";
import { understand } from "./understand";
import { SHAPED } from "./intent";
import type { Topic } from "./types";
import type { Query } from "./understand";

/**
 * Questions in the words of a shop: names on a label that stand for no single animal, the list for the next trip, and
 * who sells what. They are certain, so they come before everything that guesses.
 */
export type Label =
  | {
      say:
        | "hermit"
        | "algaeEater"
        | "cichlids"
        | "calendar"
        | "shopping"
        | "sold"
        | "remedy"
        | "breeding"
        | "crab"
        | "caughtOutside"
        | "feederFish"
        | "storageBox"
        | "carbonOut"
        | "mixing"
        | "planariaRemedy"
        | "scales"
        | "peroxide";
    }
  /** What a medicine is made of: "malachite green". */
  | { say: "substance"; name: string }
  /** "Spider plant": a plant for the windowsill that is in no record. */
  | { say: "housePlant"; name: string }
  /** "Best filter under $50". */
  | { say: "gearUnder"; kind: "filter" | "heater"; most: number }
  /** "Moon crab": the library knows crabs and not this one. */
  | { say: "unknownAnimal"; name: string; kind: string };

const HERMIT = /\bhermit(s|[ -]?crabs?)?\b/i;
/** The bare label, or one of them to take home. "Good algae eaters for shrimp" asks for suggestions. */
const ALGAE_EATER =
  /^\W*algae eaters?\W*$|^\W*algae eaters?\W* (for|in|with|at|from)\b|\b(an?|one|the|this|my|\d+) (live |small |baby )?algae[- ]eaters?\b(?!.*\b(best|which|good|recommend)\b)/i;
const OTHER_ALGAE_EATER =
  /\b(siamese|chinese|gold(en)?|false|reticulated|hillstream|borneo|best|good|which|recommend\w*|suggest\w*)\b.*algae/i;
const ASSORTED =
  /\b(assorted|mixed|assortment of|mix of)\b.*\bcichlids?\b|\bcichlids?,? (assorted|mixed)\b/i;
const CALENDAR =
  /\bremind (me|us)\b|\breminders?\b|\b(my|our|the|google|apple|outlook|phone|iphone) calendar\b|\b(set|get) (an? )?(alarm|notification|alert)s?\b/i;
const SHOPPING =
  /\b(sho(p|pp)ing|buying) list\b|\bwhat (else )?(do|should|must) (i|we) (still |also )?((need|have) to )?(buy|purchase)\b(?! (my|for (my|a|the) (fish|\w+s)|to (treat|cure|feed|kill|lower|raise)))|\bwhat (do|should) (i|we) (need to )?(get|buy|pick up) (at|from) (the |a )?(pet |fish |aquarium )?(shop|store|petsmart|petco|walmart)\b|\bwhat is (still |left )+to buy\b/i;
const SOLD =
  /\b(does|do|will|can|is|are|at)\b.*\b(petsmart|petco|walmart|(pet|fish|aquarium|chain|local) (shop|store)s?|stores?|shops?|lfs)\b.*\b(sell|sells|have|has|carry|carries|stock|stocks)\b|\bwho (sells|has|stocks)\b|\bwhere (can|do|could|should|would) (i|we|you) (buy|get|find|order)\b|\b(sold|available|stocked) (at|in|by) (petsmart|petco|walmart|(pet |chain )?(shop|store)s?)\b/i;

/** "Which medicine for ich", "what should I buy to treat ich": what shops have for an illness that is named. */
const REMEDY =
  /\b(which|what|best|any|good)\b.*\b(medicines?|medications?|meds|medicate|buy|products?)\b|\b(medicines?|medications?|meds) for\b|\bwhat (do|should|can|could) (i|we) (dose|use|give|put in)\b/i;

/** "How do guppies breed", "kribensis breeding": how it goes, and not how to stop it. */
const BREEDING =
  /^how (do|does|can|to|would) .*\b(breed|reproduce|spawn|mate|multiply|lay (their )?eggs|have babies)\b|^(breeding [\w' -]+|[\w' -]+ breeding)\W*$|^(do|does|can|will|would) (my |the |a |an )?[\w' -]+ (breed|reproduce|spawn|lay (their )?eggs|(have|make) babies)( (in|at) [\w' -]+)?\W*$/i;
const NOT_BREEDING = /\b(stop|prevent|avoid|keep .* from|not|without|control|with|and)\b/i;

const MEDICINES = /\b(medicines?|medications?|meds|treatments?|antibiotics?|cures?)\b/i;
/** "How long do I leave the carbon out". Before a medicine, and not in a fertiliser. */
const CARBON = /(?=.*\bcarbon\b(?! dioxide))(?=.*\b(out|remove|back|leave|take)\b)/i;
/** "Two medicines at the same time". Names of products are read before this. */
const MIXING =
  /\b(mix(ing)?|combin(e|ing)|two|2|both|several|different) (\w+ )?(medicines?|medications?|meds|treatments|antibiotics)\b|\b(medicines|medications|meds)\b.*\b(together|at once|same time)\b/i;
/** What the bottles are made of. A question that names a product has gone to that product. */
const SUBSTANCE =
  /\b(malachite green|formalin|formaldehyde|praziquantel|levamisole|fenbendazole|kanamycin|nitrofurazone|minocycline|doxycycline|acriflavine|gentian violet|methylene blue|metronidazole|erythromycin|copper(?= (sulph|sulf)ate)|copper)\b/i;
/** Copper is also a fish, a pipe and a coin. */
const COPPER_HARMS = /\b(does|do|will|can|would|is) .*\bcopper\b.*\b(kill|harm|hurt|toxic|bad)\b/i;
const NOT_COPPER = /\bcopper (tetras?|corydoras|pipes?|wires?|coins?|ornaments?|pots?|band)\b/i;
const PLANARIA_REMEDY = /\bno[- ]?planaria\b|\bplanaria ?(zero|x|killer)\b/i;
const SCALES = /\bscale ?-?less\b|\b(have|has|got) (no |any )?scales\b/i;
/** From open water, and not out of a shop: "can I get a snail from the pond". */
const WATERS =
  "(the |a |my |our |some )?(local |nearby |garden |backyard )?(pond|lake|river|creek|stream|ditch|canal)";
const CAUGHT = new RegExp(
  `\\b(snails?|\\w*fish|minnows?|frogs?|toads?|tadpoles?|newts?|shrimps?|turtles?|bluegills?|animals?|it|them|ones?)\\b.*\\b(from|out of) ${WATERS}\\b`,
  "i",
);
const CAUGHT_IN = new RegExp(
  `\\b(caught|catch|found|find)\\b.*\\b(in|at|by|near) ${WATERS}\\b`,
  "i",
);
const TAKES_IN = /\b(caught|catch|found|take|took|taken|get|got|bring|brought|put|add|keep)\b/i;
const PUTS_OUT = /\b(release|releas\w+|let .* go|dump\w*|(live|survive) (in|outside))\b/i;
const FEEDER_FISH = /\bfeeder (fish|gold ?fish|guppies|guppy|minnows?|comets?)\b/i;
const STORAGE_BOX =
  /\b(storage|plastic|rubbermaid|sterilite) (storage )?(box|boxes|tubs?|bins?|totes?|containers?)\b.*\b(as|for|in) (an? |my |the )?(\w+ )?(tanks?|aquariums?|fish|shrimps?|bettas?)\b|\b(live|keep|stay)\b.* in an? (\w+ )?(storage|plastic) (\w+ )?(box|tub|bin|tote|container)\b/i;
/** House plants that no record covers, and that people put in water all the same. */
const HOUSE_PLANT =
  /\b(spider plant|snake plant|monstera|aloe( vera)?|philodendron|orchid|succulent|cactus plant|begonia|bromeliad|tradescantia|(english )?ivy|zz plant|rubber plant|calathea|prayer plant|jade plant|croton|boston fern|air plant|venus fly ?trap|pitcher plant|house ?plant|coleus|hosta)s?\b/i;
/** "Filter under $50". Only dollars: fifty gallons are the size of a tank. */
const GEAR_UNDER =
  /\b(filter|heater)s?\b.*\b(?:under|below|less than|up to|max|for) (?:\$ ?(\d+)|(\d+) ?(?:dollars|bucks|usd))|(?:\$ ?(\d+)|\b(\d+) ?dollar) (filter|heater)\b/i;

/**
 * Meanings that a wording leaves no doubt about, for the model that hears questions. It knows few of these words, and
 * then asks back or picks the nearest meaning.
 */
const SURELY: readonly (readonly [RegExp, string])[] = [
  [
    /\bcopper\b.*\b(snails?|shrimps?)\b.*\b(not|isnt|isn['’]t|arent|aren['’]t|stopped|dead|dying|died)\b/i,
    "which-medicine",
  ],
  [/^(what|which|best)\b.*\bconditioner\b/i, "tap-water"],
  [
    /^(how|when|where) (do|should|can|would|to)\b.*\b(add|put|dose|pour|use)\b.*\bammonia\b(?!.*\b(remov|detox|lower|test|lock))/i,
    "cycle-ammonia",
  ],
  [
    /^(how|can|should) .*\bcycl(e|ing)\b.*\b(with|using) (some |just )?(fish )?food\b/i,
    "cycle-ammonia",
  ],
  [
    /\b(best|good|right) (starter |beginner |tank |aquarium |fish tank )?kit\b(?!.*\btest)/i,
    "tank-to-buy",
  ],
  [
    /^(do|does|will|would) .*\bneed (a |any )?filters?\b(?! \w*(chang|clean|media|floss|size))/i,
    "filter-needed",
  ],
  [
    /\b(nerf|action figure|figurine|doll|toy|coin)s?\b.*\b(tank|aquarium|water)\b/i,
    "material-safe",
  ],
  [
    new RegExp(`^(is|are|can|could|may|should|will|would|do|does)\\b.*${SHAPED.source}`, "i"),
    "material-safe",
  ],
  [
    /^how (do|will|would|can) (i|we) (know|tell) (when|if) .*\b(safe|ready|ok|okay) (for|to (add|get|put|buy)) (the |my |some |any )?(fish|animals)\W*$/i,
    "cycle-done",
  ],
  // The stage of a tank that Plan asks for.
  [/^when\b.*\b(switch|change|set|choose|mark|move)\b.*\brunning\W*$/i, "cycle-done"],
  [/\bpregnan(t|cy)\b(?!.*\bsafe\b)/i, "pregnant"],
  [/\band\b.*\b((cross|inter) ?-?breed|hybrid)/i, "crossbreed"],
  [/\b(cross ?-?breed|inter ?-?breed|hybridi[sz]e|cross) .*\b(and|with)\b/i, "crossbreed"],
  [/\b(in|for) (a |an |the |his |her |my |\w+ )?(fish ?)?bowl\b/i, "tank-size-for"],
  [/\b(led|lights?|lamps?)\b.* for (my |the |live |aquarium )?plants\b/i, "plant-light"],
  [
    /\b(coolest|prettiest|most (beautiful|colou?rful)|nicest|best)( looking)? (fish|animals?)\W*$/i,
    "what-next",
  ],
  [
    /^(can (i|we|you) (keep|have|put) (any |some |tropical )*fish|(what|which)( fish| animals?)?( can| could)? (i |we |you )?(keep|have|put|live|go|lives)|(what|which|best) (fish|animals?)) (in|for) (a|my) ((0?\.\d+|[1-4](\.\d+)?)[ -]?(g|gal|gallons?)|1?\d[ -]?(l|lit(re|er)s?))\b( tank| aquarium| jar| vase| cube)?\W*$/i,
    "tiny-tank",
  ],
  [
    /^(can (i|we|you) (keep|have|put) (any |some |tropical )*fish|(what|which)( fish| animals?)?( can| could| should)? (i |we |you )?(keep|have|put|live|go|lives|fits)) in (a|my) [\d.]+[ -]?(l|lit(re|er)s?|g|gal|gallons?)\b( long| high| tall| breeder)?( tank| aquarium)?\W*$/i,
    "what-next",
  ],
  [/\bwhat should i (buy|get)( \w+)? for (this|my|the) tank\W*$/i, "what-next"],
  [/\bget rid of (anything|anyone|any( fish| of (them|my fish))?)\W*$/i, "who-goes"],
  [
    /^(is|are) (my |the )?(ph|gh|kh|hardness|water) .*\b(too|ok|okay|right|fine|good|suitable) .*\bfor\b/i,
    "right-water",
  ],
  [
    /^what (ph|gh|kh|hardness|water) (should|do|does|would) .*\b(have|need|like|want|prefer)\b/i,
    "right-water",
  ],
];

/** A tank by its size, to the end of the question: "a 10 gallon tank", "my 20g long". */
const SIZED =
  "(a |an |my |our |the |this )?(new |small |planted |heated |cycled )*\\d+(\\.\\d+)?[ -]?(l|lit(re|er)s?|g|gal|gallons?)( (long|high|tall|breeder|cube|tank|aquarium|fish ?tank|setup))*";
/** The kinds and their numbers. What else is said, such as a filter, makes it another question. */
const KINDS = "(?!.*\\b(with|without|filters?|heaters?|plants?|together)\\b)(\\S+ ){1,8}?";
/**
 * "Can I keep neon tetras in a 10 gallon tank" is the first thing that many people ask, and it names the kind and the
 * size. It is the same question as whether they can be added, asked about a tank of that size.
 */
const FITS_IN_SIZE = [
  `(can|could|may|should) (i|we|you) (keep|have|put|get|house|fit|add) ${KINDS}(in|into|to|for) ${SIZED}`,
  `(can|could|will|would|do|does) ${KINDS}(live|fit|go|survive|thrive|work|be (ok|okay|fine|good|happy)|do (ok|okay|fine|well))( (ok|okay|fine|well|happily|comfortably))? in ${SIZED}`,
  `(is|are) ${KINDS}(ok|okay|fine|good|suitable|alright|happy) (in|for) ${SIZED}`,
  `(is|are|will|would) ${SIZED} (be )?(ok|okay|fine|good|suitable|alright|enough|(big|large) enough)( room| space)? for ${KINDS.replace("{1,8}?", "{0,7}")}\\S+`,
].map(
  (words) => new RegExp(`^(hi |hey |hello |so |ok |okay )?,? ?${words}( please)?[\\s?.!]*$`, "i"),
);

/** The same turned round, where a yes would say that it does not fit: "is a 10 gallon too small for neons". */
const TOO_SMALL_SIZE = new RegExp(
  `^(hi |hey |hello |so |ok |okay )?,? ?(is|are|will|would) ${SIZED} (be )?(way |just |a bit |a little )?too (small|little|tiny) for \\S+`,
  "i",
);

/** "Can I keep 6 guppies": a number of one kind, and nothing else. */
const THIS_MANY =
  /^(hi |hey |hello |so |ok |okay )?,? ?(can|could|may|should) (i|we|you) (keep|have|get|add|put) (\d+|two|three|four|five|six|seven|eight|nine|ten|twelve|a dozen)( (?!(and|with|in|into|for|of|or|to|more|times|days|weeks|different|kinds|types)\b)[\w'-]+){1,4}( please)?[\s?.!]*$/i;

/** "Is a castle safe for my betta" is about the castle, also right after a question about an illness. */
const SAFE_PIECE =
  /^(hi |hey |hello |so |and |ok |okay )?,? ?(is|are|would|will) (?!.*\b(food|snails?|medicine|salt|plants?)\b)(a |an |the |this |these |that |my )?([\w-]+ ){0,2}(ornaments?|decorations?|decor|castles?|skulls?|statues?|figurines?|driftwood|rocks?|stones?|shells?|caves?|lego|toys?)( be)? (safe|ok|okay|fine|bad|dangerous|harmful|toxic|good)( (for|with|in|around) [\w' ’-]+)?[\s?.!]*$/i;

/** The meaning of a question whose words say it for certain. */
export const surely = (text: string): string | undefined =>
  SURELY.find(([pattern]) => pattern.test(text))?.[1] ??
  (FITS_IN_SIZE.some((pattern) => pattern.test(text.trim())) ? "add-these" : undefined) ??
  (THIS_MANY.test(text.trim()) ? "add-these" : undefined) ??
  (SAFE_PIECE.test(text.trim()) ? "material-safe" : undefined) ??
  (TOO_SMALL_SIZE.test(text.trim()) ? "tank-big-enough" : undefined);

/** A name of a shop after an animal says where it is from, and the rules below know no shops. */
const AT_SHOP =
  /,? \b(from|at|in) (the )?(petsmart|petco|walmart|(local |pet |fish |aquarium )+(shop|store))\b/gi;
/** "Glass catfish petco". */
const SOLD_BARE =
  /^(?!.*\b(can|should|is|are|will|how|what|why|my)\b).{3,40} (petsmart|petco|walmart)\W*$/i;

/** "Goldfish flakes for my tetras": the fish that eat them are named last. */
const SOLD_AS_FOOD =
  /\b(betta|goldfish|cichlid|guppy|tropical fish) (food|flakes?|pellets?|granules?|wafers?) (?=(for|to|with) )/gi;

/**
 * The question in the words that the rules know: without the name of the shop that an animal stands in, and without
 * the fish on a tub of food.
 */
export const plainlyAsked = (text: string): string =>
  sizesInDigits(text)
    .replace(AT_SHOP, "")
    .replace(/\b(siamese|chinese) (one|kind|type)\b/i, "$1 algae eater")
    .replace(
      /^(?:is|are) (?:an? |the )?(.+?) (?:the same|different)(?: fish| thing| plant)? (?:as|from|to) (?:an? |the )?(.+?)\W*$/i,
      "$1 vs $2",
    )
    // Nerites are the ones that people look for, and every other snail in the shops breeds.
    .replace(
      /^(what|which) snails? (do not|dont|don['’]t|wont|won['’]t|never|cant|can['’]t) (breed|reproduce|multiply).*$/i,
      "do nerite snails breed",
    )
    // "A hollow log": a shape that shops sell, and the rules below know it as an ornament.
    .replace(/\bbetta logs?\b/i, "hollow log")
    .replace(SHAPED, (shape) => `${shape} ornament`)
    .replace(/\b(penny|pennies|nickels|quarters|dimes?)\b/i, "coins")
    .replace(/^(what (?:is|are) (?:an? )?)feeder (?=\w)/i, "$1")
    .replace(
      /\b(?:dog|cat|horse|sheep|pet)['’]?s? (?:de)?-?worm(?:er|ing tablet)s?\b/i,
      "human medicine",
    )
    .replace(/\bhot glue\b/i, "glue")
    .replace(/\b(?<!blue )(?:freshwater )?lobster\b/i, "crayfish")
    .replace(
      /\b(glow(ing)?[- ]in[- ]the[- ]dark|glofish|neon|rainbow|colou?red|dyed|pink|blue|purple) (?=(gravel|pebbles)\b)/i,
      "painted ",
    )
    .replace(/\bput (?=(a|another) (pair|couple|trio|group|few)\b.* in\b)/i, "add ")
    .replace(SOLD_AS_FOOD, "$2 ")
    .replace(/^(food|flakes?|pellets?|granules?|wafers?) for /i, "can I feed $1 to ")
    .replace(/\b(what (should|can|do) (i|we)) buy (?=(for|against) .*\balgae\b)/i, "$1 use ");

/** What may stand before a kind of animal without naming another one: "two small brown snails". */
const DESCRIBING = new Set(
  "are is was were do does did can could should would will may and or but if when why where who a an the some any more few several many much my our your his her their other another these those this that of no not all both only just each every one two three four five six seven eight nine ten dozen extra additional next last new old adult young baby pregnant female male dead sick live living wild big small little large tiny dwarf nano mini huge giant medium cheap easy hardy peaceful aggressive colourful colorful bright pretty cute nice cool good best great safe common popular rare freshwater tropical coldwater coolwater cold cool warm water bottom top mid middle surface community schooling shoaling social active calm quiet lively algae eating cleaner cleaning cleanup clean crew pet red blue green yellow orange black white brown purple pink gold golden silver grey gray striped spotted clear long short fat thin different various mixed assorted random single lone lonely couple pair group school which what how whose right wrong real fancy show decent suitable compatible friendly plant reef hungry beautiful interesting unusual weird favourite favorite low tech planted ordinary regular normal standard remaining current existing first second third half adding keeping getting buying having feeding breeding".split(
    " ",
  ),
);
const BEFORE =
  /^(a|an|some|any|my|our|the|this|these|one|two|three|four|five|six|eight|ten|\d+|add|get|buy|keep|have|put|with|about)$/;
const ABOUT_AN_ANIMAL: ReadonlySet<Query["intent"]> = new Set<Query["intent"]>([
  "add",
  "how-many",
  "together",
  "care",
  "feeding",
  "cost",
  "general",
  "define",
]);

/** A kind with a name before it that is in no record: "can I add a moon crab". */
function strangerIn(q: Query, kb: Kb): Label | null {
  if (!ABOUT_AN_ANIMAL.has(q.intent)) return null;
  const typed = terms(q.raw);
  for (const { generic, text } of q.animals) {
    const kind = text.split(" ").at(-1) ?? "";
    const at = typed.indexOf(kind);
    if (!generic || at < 1) continue;
    const [first, before] = [typed[at - 1], typed[at - 2] ?? ""];
    const named =
      (at === 1 || BEFORE.test(before)) &&
      first.length > 2 &&
      !/\d/.test(first) &&
      !DESCRIBING.has(first) &&
      !BEFORE.test(first) &&
      // "Neocaridina shrimp" and "livebearer fish" say a group of the library in two words.
      !kb.species.some((s) =>
        [s.group, s.kind, s.scientific, s.name, ...s.aliases, ...s.varieties].some(
          (name) => [...words(name), ...terms(name)].includes(first) && terms(name).includes(kind),
        ),
      );
    if (named) return { say: "unknownAnimal", name: `${first} ${kind}`, kind };
  }
  return null;
}

/** A label in the words as they were typed. `sample` is the tank that the app starts with, which nobody shops for. */
export function labelIn(raw: string, sample: boolean): Label | null {
  const text = raw.replaceAll("’", "'").replace(/\s+/g, " ").trim();
  if (HERMIT.test(text)) return { say: "hermit" };
  if (MEDICINES.test(text) && CARBON.test(text)) return { say: "carbonOut" };
  if (PLANARIA_REMEDY.test(text)) return { say: "planariaRemedy" };
  const substance = SUBSTANCE.exec(text)?.[1].toLowerCase();
  if (substance && (substance !== "copper" || (COPPER_HARMS.test(text) && !NOT_COPPER.test(text))))
    return { say: "substance", name: substance };
  if (/\bperoxide\b/i.test(text) && /\b(safe|hurt|harm|kill|ok|okay|bad|use|put|add)\b/i.test(text))
    return { say: "peroxide" };
  if (MIXING.test(text)) return { say: "mixing" };
  if (FEEDER_FISH.test(text) && !/^what (is|are)\b/i.test(text) && !/\bturtles?\b/i.test(text))
    return { say: "feederFish" };
  if (((CAUGHT.test(text) && TAKES_IN.test(text)) || CAUGHT_IN.test(text)) && !PUTS_OUT.test(text))
    return { say: "caughtOutside" };
  if (STORAGE_BOX.test(text)) return { say: "storageBox" };
  const plant = HOUSE_PLANT.exec(text)?.[1].toLowerCase();
  if (plant) return { say: "housePlant", name: plant };
  const under = GEAR_UNDER.exec(text);
  if (under)
    return {
      say: "gearUnder",
      kind: /^heater/i.test(under[1] ?? under[6]) ? "heater" : "filter",
      most: Number(under[2] ?? under[3] ?? under[4] ?? under[5]),
    };
  if (ASSORTED.test(text)) return { say: "cichlids" };
  if (ALGAE_EATER.test(text) && !OTHER_ALGAE_EATER.test(text)) return { say: "algaeEater" };
  if (CALENDAR.test(text)) return { say: "calendar" };
  if (SOLD.test(text) || SOLD_BARE.test(text)) return { say: "sold" };
  if (BREEDING.test(text) && !NOT_BREEDING.test(text)) return { say: "breeding" };
  if (REMEDY.test(text) && !SHOPPING.test(text)) return { say: "remedy" };
  if (!sample && SHOPPING.test(text) && !/\b(sick|ill|dying)\b/i.test(text))
    return { say: "shopping" };
  return SCALES.test(text) ? { say: "scales" } : null;
}

/** A word for a few small animals of the water and for the many that shops sell, which drown in it. */
function vagueIn(q: Query, design: TankDesign, kb: Kb): Label | null {
  const isCrab = q.animals.some((a) => a.generic && a.text === "crab");
  // One that lives here has a name.
  return isCrab && ABOUT_AN_ANIMAL.has(q.intent) && !keptOf(design, membersOf(kb, "crab")).length
    ? { say: "crab" }
    : null;
}

const MOSS_BALL = "marimo";
/** Answers that need every animal and illness of the question, whatever the ear made of it. */
const NAMED_AS_TYPED: ReadonlySet<Label["say"]> = new Set<Label["say"]>([
  "remedy",
  "substance",
  "planariaRemedy",
  "scales",
  "mixing",
]);

/** Puts the label in the query, unless the rest of the question makes it something else. */
export function labelled(
  q: Query,
  label: Label | null,
  design: TankDesign,
  kb: Kb,
  topic: Topic | null = null,
): Query {
  // The ear may have left out the name of an illness, or an animal that the question only mentions.
  const plain = understand(q.raw, design, kb, null);
  const { raw } = q;
  // "What medicine can I use with shrimp", after "my fish has white spots".
  const before =
    label?.say === "remedy" && !plain.problems.length && MEDICINES.test(raw)
      ? (topic?.problems ?? []).flatMap((id) => kb.problemsById.get(id) ?? [])
      : [];
  const named = before.length ? before : plain.problems;
  const isSold = (): boolean =>
    kb.products.some((p) => p.kind === "medicine" && named.some((x) => p.treats?.includes(x.id)));
  // "Peace lily with my betta" is about the plant, and it is no water plant.
  const drowns = plain.plants.filter((p) => !p.generic && !growsUnderWater(p.item));
  // Whether a tank needs a lid depends on who jumps, and the ear keeps only the lid.
  if (!label && q.intent === "lid" && !q.animals.length) return { ...q, animals: plain.animals };
  const plantMeant =
    drowns.length > 0 && (q.intent === "suggest-plants" || (q.intent === "general" && !q.basic));
  // "Moss balls" is the name of one plant, and the moss that is tied to wood is another.
  const ball = plain.plants.filter((p) => p.item.id === MOSS_BALL);
  if (!label && (plantMeant || (ball.length && q.intent === "general")))
    return {
      ...q,
      intent: "plant",
      plants: plantMeant ? drowns : ball,
      animals: [],
      basic: undefined,
      reply: undefined,
    };
  const sure = ((): Label | null => {
    switch (label?.say) {
      case "sold":
        // "Where can I buy live plants in Texas" is a question for the law or for the library.
        return q.animals.length && q.intent !== "legal" ? label : null;
      case "breeding":
        return q.animals.length === 1 && q.intent !== "legal" ? label : null;
      case "remedy":
        return isSold() ? label : null;
      case "scales":
        return plain.animals.length === 1 ? label : null;
      case "housePlant":
        return plain.plants.some((p) => !p.generic) || plain.animals.length > 1 ? null : label;
      case "shopping": {
        if (isSold()) return { say: "remedy" };
        // The ear still has the animals of the question before in mind. Only "for him" means them.
        const about = /\b(him|her|them|it|that|those)\b/i.test(q.raw) ? q : plain;
        if (about.animals.length || about.plants.length || about.problems.length) return null;
        // In a tank that has everything, "what do I need to buy" asks what any tank needs.
        return /\b(list|still|left|else)\b/i.test(q.raw) ||
          shoppingList(design, kb, METRIC).trips.some((t) => t.items.some((i) => !i.owned))
          ? label
          : null;
      }
      case "algaeEater":
        // One that lives here has a name.
        return design.livestock.some(
          (l) => l.count > 0 && kb.speciesById.get(l.speciesId)?.group === "algae-eater",
        )
          ? null
          : label;
      case undefined:
        if (q.linked || q.reply) return null;
        return strangerIn(q, kb) ?? vagueIn(q, design, kb);
      default:
        return label;
    }
  })();
  if (sure && NAMED_AS_TYPED.has(sure.say)) q = { ...q, problems: named, animals: plain.animals };
  if (!sure) return q;
  return {
    ...q,
    label: sure,
    basic: undefined,
    reply: undefined,
    // Malachite is a stone as well.
    ...(sure.say === "substance" && { materials: [] }),
  };
}
