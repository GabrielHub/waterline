import type { GlossaryTerm, Material, Plant, Problem, Species } from "../data/schema";
import type { TankDesign } from "../domain/types";
import { clean, PLACES } from "./language";
import type { Gear } from "./lexicon";
import type { Named } from "./mentions";
import { SPILLED } from "./retrieve";
import type { Treatment } from "./treatments";
import type { Intent, TestValues } from "./types";
import type { Wishes } from "./wishes";

/** What was found in a question, before deciding what it asks for. */
export interface Findings {
  /** Cleaned and with spelling corrected. */
  text: string;
  /** The same with each animal's name cut to its kind, for the rules that go by single words. */
  said: string;
  animals: readonly Named<Species>[];
  /** Those of the animals that only say whose tank is meant: "in with my goldfish". */
  settled: readonly Named<Species>[];
  plants: readonly Named<Plant>[];
  materials: readonly Material[];
  problems: readonly Problem[];
  terms: readonly GlossaryTerm[];
  gear: readonly Gear[];
  readings: TestValues;
  wishes: Wishes;
  /** Salt, copper or a medicine that somebody wants to use. */
  treatment: Treatment | null;
  /** What the question wants to put in, when that is no animal or plant: "medicine", "a heater". */
  thing: string | null;
}

const MARINE =
  /\b(salt ?water|marine (fish|tank|aquarium)|reef( tank| fish)?|clown ?fish|anemones?|sea ?horses?|(blue|yellow) tangs?|star ?fish|lion ?fish|nemo|dory)\b|\bcorals?\b(?! (sand|gravel|skeleton|chip))/;

/** Ornaments that shops sell by what they look like. Nearly all of them are resin. */
export const SHAPED =
  /\b(ship ?wrecks?|anchors?|(hollow|half|floating|fake) logs?|(treasure|pirate) chests?|bridges?|(barnacle |wine )?barrels?|diving helmets?|pagodas?)\b/i;

/** Subjects that only the articles cover, whichever animal the question names. */
const TOLD_IN_ARTICLES =
  /\b(legal|illegal|law|banned|releas(e|ing)|pond|euthan\w*|humane\w*|flush|acclimat\w*|drip|quarantin\w*|(aquarium|table|epsom|add) salt|holiday|vacation|fish sitter|power cut|power outage)\b/;
/** A tank whose filter cannot be ready, whatever the open plan says. */
export const JUST_STARTED = new RegExp(
  [
    "\\bnew (tank|aquarium)\\b|\\bjust (set ?up|started|filled)\\b|\\bday (1|one)\\b|\\bfirst day\\b",
    "\\b(set ?up|started|filled|bought|got)\\b.*\\b(tank|aquarium|it)\\b.*\\b(today|yesterday|last night|this (morning|week)|(a|one|two|three|\\d) (days?|weeks?) ago)\\b",
    "\\b(tank|aquarium|it)\\b.*\\b(set ?up|started|filled)\\b.*\\b(today|yesterday|last night|this (morning|week)|(a|one|two|three|\\d) (days?|weeks?) ago)\\b",
  ].join("|"),
);
/** "Is my water safe", "what do my test results mean": answered from the last test. */
const OWN_WATER = new RegExp(
  [
    "\\b(is|are|hows|how is|how are|was|were) (all )?(my|the|our) (tank |aquarium |last |latest )?(water|(water )?(tests?|readings?|test results?|results?|parameters|levels))\\b(?!.*\\b(changes?|level|line|cloudy|clear|hard|soft|cold|warm|hot)\\b).*\\b(safe|good|ok|okay|alright|fine|bad|healthy|toxic|dangerous|normal|right)\\b",
    "^(hows|how is|how are) (my|the|our) (tank )?(water|test results?|readings?|parameters)\\b.{0,12}$",
    "\\b(my|the|our|last|latest) (last |latest |water )*(tests?|test results?|readings?|results?)\\b.*\\b(mean|say|show|tell)",
    "^(what|whats) (is |are |was )?(my|the) (current |last |latest |tank |water )*(nitrates?|nitrites?|ammonia)( levels?| readings?| values?)?( now| right now| today)?\\s*\\??$",
  ].join("|"),
);
/** Asks for a day: "when can I add the shrimp", "how long until I can get neon tetras". */
const WHEN_TO_ADD =
  /\b(when|how soon|how long (before|until|till|should i wait))\b.*\b(add(ing)?|put(ting)?|introduc(e|ing)|get|buy)\b/;
/** A yes or no for today, in a tank whose filter may not be ready. */
const ADD_NOW =
  /\b(can|could|should|may|is it|safe|ok|okay|ready|time)\b.*\b(add|put|get|introduce|move|stock)\b.*\b(now|today|tonight|already|yet|tomorrow|straight away|this week(end)?)\b/;
/** "Can I add fish", "is it ok to get some more fish": no kind is named, so the question is whether the tank is ready. */
export const ADD_ANY =
  /\b(can|could|may|should|shall|is it|safe|ok|okay|ready)\b.*\b(add|put|get|introduce|buy|have) ((in|some|any|a few|a couple of|more|new|extra|other|another|my|the|first) )*(fish|animals?|livestock)( (in|into|to)( (my |the |this |our |a )?(new )?(tank|aquarium|water|it|there))?)?( (now|today|tonight|yet|already|again|safely|straight away|right away|please|if|when|while|and|but|or|so)\b.*)?\s*\??$/;
/** "Should I stop feeding": yes or no for today. */
export const STOP_FEEDING =
  /\b(should|do|must|can|could|shall|have to|need to) (i|we)\b.*\b(stop|skip|pause|quit)\b.*\bfeed/;
const LAW =
  /\b(legal\w*|illegal\w*|laws?|banned|licen[cs]e|permit|allowed to (keep|own|buy|have|sell))\b/;
/** "Can I buy axolotls in California". */
const BUY_THERE = new RegExp(
  `\\b(buy|keep|own|have|get|sell|import|order)\\b.*\\b(in|into|to) (the )?(${PLACES.join("|")})\\b`,
);
/** "Which of my fish is the most active?" */
const LIVELIEST =
  /\b(which|what)\b.*\b((most|least) (active|lively|energetic|calm)|liveliest|busiest|calmest)\b(?!.*\b(add|get|buy)\b)/;
/** "Which fish makes the most mess". */
export const MESSIEST =
  /\b(which|what|who)\b.*\b(mess(y|ier|iest)?|poo\w*|waste|dirt(y|ier|iest)?)\b(?!.*\b(eats?|cleans?|clean up)\b)/;
/** "Which fish should I get rid of first?" */
const WHICH_ONE =
  /\b(which|what) (one|fish|animals?|of)\b.*\b(rid of|remove|rehome|give away|sell|take out)\b/;
export const SHOPPING =
  /\bshopping list\b|\b(need|have|left|still) to (buy|get|purchase)\b(?! rid)|\bwhat (should|must) i buy\b(?!.*\b(next|fish|animals?|plants?)\b)|\b(what|which) (equipment|gear|kit|supplies)\b.*\b(need|buy)\b/;
export const TIME_IT_TAKES =
  /\bhow (long|much (time|work)|many (minutes|hours))\b.*\b(each|every|a|per) (day|week|month)\b/;
const PRICE =
  /\bhow much (is|does) it (cost )?to\b|\b(costs?|prices?|pay|expensive|afford|electricity|power bill|dollars?|money)\b/;
/** Something is wrong with an animal or a plant. */
const SYMPTOM = new RegExp(
  [
    SPILLED.source,
    "\\bleak(s|ing|y)?\\b|\\bjump(s|ed|ing)\\b|\\b(loud|noisy)\\b.*\\bfilter\\b",
    "\\b(plants?|moss|leaves) (is|are|has|have|look\\w*|went|gone?|going|turning) (all |turned |going |gone )?(brown|yellow|black)\\b",
    "\\bgasp|\\b(save|rescue|revive) (my|the|a|this|him|her|it)\\b",
    "\\b(fins?|tails?)\\b.*\\b(shorter|shrinking|shrunk|disappearing|missing|wearing away|eaten away)\\b",
    "\\b(fish|hes|shes|theyre|he|she|they|shrimps?|snails?|animals?|betta|tetras?|cichlids?|catfish)\\b.*\\b(is|are|hes|shes|theyre|seems?|looks?|acting|being|been|getting|gone|just) (\\w+ ){0,3}(slow|lazy|sluggish|sleepy|weak|tired|lifeless|listless|funny|weird|strange|odd|off)\\b",
    "\\b(swim\\w*|zoom\\w*|racing|darting|dashing)\\b.*\\b(crazy|mad|nuts|frantic\\w*|manic|wild(ly)?)\\b",
    "\\bstringy\\b|\\b(white|clear|long) poo\\w*\\b",
    "\\b(fins?|tails?)\\b.*\\b(falling (apart|off)|shredded|splitting|(black|white|red|brown) (edges?|tips?|lines?))\\b",
    "\\beyes?\\b.*\\b(big(ger)?|huge|bulg\\w*|swollen|pop\\w*|stick\\w*|cloudy)\\b",
    "\\bat the (top|surface)\\b.*\\bbreath|\\bbreath\\w*\\b.*\\bat the (top|surface)\\b",
    "\\b(hit|bang|bump|crash)(s|ting|ing)? (into |against )?(the )?(glass|walls?)\\b",
    "\\beat(s|ing|en)? (my |the |all )+plants\\b",
    "\\bwater on the floor\\b|\\bfloor is wet\\b|\\bheater\\b.*\\bcold\\b|\\bph\\b.*\\bcrash",
    "\\bwhite (spots?|dots?|fuzz|fluff|patch|film|string)",
    "\\bspots? on\\b",
    "\\b(black|white|green|brown|blue|grey|slimy|fuzzy|hairy) (\\w+ )?(stuff|things?|gunk|growths?|goo)\\b",
    "\\b(dying|died|dies|sick|ill|unwell|letharg|dead)",
    "\\b(not|wont|isnt|arent|stopped|stop|doesnt|dont|refus\\w*|quit) (eat|feed|swim|mov|grow)\\w*",
    "\\bclamped|\\bfungus|\\bfungal|\\bcotton|\\bfuzz|\\bbloat|\\bpine ?con|\\bpop ?eye|\\bswollen",
    "\\b(flash|scratch|rubb)ing\\b",
    "\\bswim(s|ming)? (sideways|upside|weird|strange|funny|erratic|in circles|on its side)",
    "\\bupside down\\b(?! cat)|\\bon (its|their|his|her) side\\b",
    "\\bred (streaks?|gills?|patch|sores?)|\\brott(en|ing)|\\bragged|\\btorn\\b",
    "\\b(lying|laying|sitting|resting|stuck|hanging) (on|at|near) the (bottom|floor|surface|top)",
    "\\bfloating (upside|to the|at the)|\\b(heavy|fast|rapid) breathing|\\bbreath\\w*\\b.*\\b(fast|heav|hard|rapid)",
    "\\bscales? .*\\b(stick|stand|rais|up|out)\\w*|\\b(big|fat|round|huge) (belly|stomach|tummy)|\\b(is|are|looks?|getting|got) (very |so |really |too )?(fat|thin)\\b",
    "\\b(bully|bullie|chas|nip|bit|attack|fight)(s|e|es|ed|ing)?\\b.*\\b(fins?|tails?|the|my|its|other|others|each other)\\b",
    "\\b(black|brown|red) (spots?|patch\\w*|marks?)",
    "\\b(losing|lost|lose) (its |their |his |her )?(colou?r|weight|scales?)|\\bskinny|\\bbent (spine|back)",
    "\\b(wounds?|ulcers?|sores?|parasites?|mucus|disease|stringy)\\b|\\bworms?\\b(?! food)",
    "\\bslim(e|y) (coat|on)|\\btwitch|\\bdarting|\\bglass surf|\\bjumped out|\\bpale\\b",
    "\\bhiding\\b(?! (place|spot|hole|space))|\\bmoult(ing)? (problem|issue|death)",
    "\\bturn(ing|ed) (white|pale|black|yellow|brown)|\\bmelt(ing|ed|s)?\\b|\\bholes? in\\b",
    "\\b(yellow(ing)?|brown|dying|transparent) leaves|\\bleaves\\b.*\\b(yellow|brown|dying|holes?|transparent)",
    "\\b(sting|shock|tingl)",
    "\\b(heater|filter|pump|tank|aquarium|air ?stone|bubbler)\\b.*\\b(stuck on|broken|broke|explod\\w*|burst|shatter\\w*|smash\\w*|crack(ed|s)?|leak(s|ing)?|failed|stopped|loud|noisy|noise|buzz\\w*|rattl\\w*|gurgl\\w*|humming|(not|isnt|wont) (work|heat|run)(ing)?)\\b",
    "\\bpest snails?\\b|\\bsnails? (everywhere|all over|outbreak|explosion|infestation)|\\btoo many snails|\\bsnails?\\b.*\\bget(ting)? rid of (them|it|these)|\\bget(ting)? rid of (the |my |these |all )*(tiny |little |small |bladder |pond |ramshorn |(malaysian )?trumpet )*snails",
  ].join("|"),
);
const ALGAE =
  /\b(green|brown|black|red) (stuff|film|dust|slime|gunk|coating|fuzz|fluff|hair|patches|spots?|layer|crud|muck) (\w+ )?(on|over|covering|across) (the |my |all |all the |all my )*(glass|plants?|rocks?|wood|gravel|sand|walls?|leaves|decor\w*|ornaments?|filter|tank)\b|\balgae\b(?! ?eat| ?wafer)|\bgreen water\b|\bbba\b|\bcyano|\bdiatoms?\b|\bbrown (dust|film|stuff)|\bslime\b/;
const WATER_LOOKS =
  /\b(cloudy|murky|milky|hazy|foggy|bugs?|oil|smells?|stinks?|foamy?|oily)\b|\bbubbles on\b|\bsurface film\b|\b(brown|yellow|tea coloured) water\b|\bwater (is |looks |turned |went )?(brown|yellow|green|white)\b/;
/** "My snail is floating" tells what an animal does. */
const DESCRIBES =
  /^((help|hi|hello|so|and|but) )*(my|our|one of|some of|a few of|the|all)\b.*\b(is|are|was|were|has|had|keeps?|looks?|seems?|got|goes|does|doesnt|wont|isnt|arent|started|stopped|\w+ing)\b/;
/** The question is whether something may be done. */
const CAN =
  /^((so|ok|okay|hey|hi|and|but|also|then|well) )*(can|could|may|might|should|shall|would|will|is it|are|is|do you think|am i|ok to|do|does|if i)\b/;
const ADD =
  /\b(add|adding|get|getting|buy|buying|put|putting|introduce|introducing|fit|fits|have|keep|keeping|house|stock|stocking|include|throw in|bring home|squeeze|(room|space) for|handle|support|wants?|plan(ning)?|thinking (of|about)|consider(ing)?)\b/;
/** "What about four guppies" proposes them. */
const WHAT_ABOUT = /^((and|ok|okay|but|so) )?(what|how) (about|if)\b/;
const CAN_HAVE = /\b(add|get|buy|have|put|fit|room|space)\b/;
/** Words that offer an animal a place in the tank without "add". */
const PROPOSES =
  /\b(ok|okay|fine|suitable|suits?|possible|good|right|alright|live|living|survive|work|safe|happy|go|join|stay|thrive|cope|be (in|with|here))\b/;
/** "Do plecos get big" adds nothing. */
const GETS =
  /\bget(s|ting)? (too |so |very |really )?(big|bigger|large|larger|old|cold|bored|stressed|scared|tired)\b/;
const RECOMMEND =
  /^(what|which|any|suggest|recommend|give me|show me|i want|im looking|looking for|ideas|whats|help me (pick|choose))\b|\b(suggest|recommend|ideas? for|what (else|should i|can i|could i|would) .*(add|get|put|keep|stock|plant|grow)|(something|anything)( more| less)? (to|that|for|with|small|bright|colourful|easy|cheap|active|lively|calm)|best (fish|plants?|snails?|shrimp|bottom|algae eat))/;
const LIVING =
  /\b(fish|animals?|stock|species|livestock|critters?|creatures?|dwellers?|eaters?|schoolers?|snails?|shrimps?|mates?|centrepiece|clean ?up crew|school|cichlids?|tetras?|catfish|crew|inhabitants?|residents?|something|anything|else|next)\b|\bwhat (should|can|could) i (add|get|buy|keep)\b(.{0,12}$|.*(\b(top|bottom|middle|surface|under|below|less than|up to)\b|\$))/;
const PLANTY = /\b(plants?|moss(es)?|carpet(ing)?|floaters?|floating plants?|greenery)\b/;
/** Asks for animals without a name: "can I add fish to my shrimp tank". */
const WANTS_ANIMALS =
  /\b(add|put|get|have|keep|buy|go|live|stock)\b.*\b(fish|animals?|snails?|shrimps?|anything|something|others?|else|mates?)\b|^(what|which|any)\b.*\b(fish|animals?|snails?|mates?)\b/;
/** "What's a good first fish". */
/** "Which fish should go", "which of my fish don't fit". */
const WHO_GOES =
  /^(which|what|who)( (one|ones|of (my|the|these|them)|my|fish|animals?))* ((should|must|has to|have to|needs to|need to) (go|leave|move out)|(do i|should i|must i) (rehome|give away)|(dont|doesnt|do not|does not|cant|wont) (fit|belong|get along|go together|stay|suit))\b/;
const OTHERS_IN =
  /^(so |and )?(what|which|any)( (other|others|more|else|kind of|type of|sort of|fish|animals?|snails?|shrimps?))+ (can|could|should|will|would) (go|live|fit|be|survive|work)( in)?( (here|there|it|with (him|her|them|it)|this tank|my tank|the tank))?\s*\??$/;
const FIRST_FISH =
  /\b(good|best|easy|easiest|ideal|what|whats|which|recommend|suggest)\b.*\b(first|starter|beginner) (ever )?(fish|pets?|animals?)\b|\b(fish|animals?)\b.*\bfor (a |an )?(total |complete |absolute )?(beginners?|starters?|newbies?|first timers?|my first tank)\b|\b(what|which) (fish|animals?) (should|can|could|do|would) i (start|begin) with\b/;
/** "Is there room for more fish", "can I fit any more in". */
const ROOM_FOR_MORE =
  /\b(room|space) (left )?(for|to add) ((any|some|a few|more|other|another|new|extra) )*(fish|animals?|more|others?)\b|\bfit (any |some |a few )?more\b/;
/** "What temp should I set the heater to". */
const SET_HEATER =
  /\b(set|turn|put|dial)\b.*\bheater\b.*\b(to|at|on)\b|\bheater\b.*\bset (to|at)\b/;
/** What a plant in trouble looks like. */
const PLANT_ILL =
  /\b(see ?-?through|transparent|translucent|glassy|(pin ?)?holes?|(black|brown|white|yellow|dark) (spots?|dots?|patch\w*|edges?|tips?|bits?|marks?)|spots?|dots?|yellow(ing)?|brown(ing)?|pale|melt\w*|rott?(s|en|ing)?|mush\w*|slimy|leggy|lanky|spindly|stretched|stunted|curl\w*|twisted|shrivel\w*|wilt\w*|droop\w*|disintegrat\w*|fall(s|ing|en)? (off|apart|to bits)|fell (off|apart)|(drop\w*|shed\w*|los(e|es|ing)|lost) (its |their |all |the |a lot of )*lea(f|ves)|dying|die[sd]?|dead|sick|(going|gone|went|turn\w*|turned|looks?|looking|getting|got) (all )?(black|brown|yellow|white|pale|clear)|(not|isnt|arent|wont|stopped|doesnt|dont) (doing well|grow\w*|do well|thriv\w*))\b/;
/** Leaves and stems in general, when no plant has a name. */
const GREENERY = /\b(plants?|lea(f|ves)|stems?|moss(es)?|carpet)\b/;
const HARDSCAPE =
  /\b(ornaments?|decorations?|decor|statues?|toys?|lego|antiques?|vases?|teapots?|mugs?|plates?|figurines?|castles?|skulls?|ship|bottles?|jars?|coins?|jewell?ery|metals?|plastics?|ceramics?|pottery|stones?|rocks?|wood|shells?|driftwood|resin|concrete|bricks?|tiles?|terracotta|glass beads?)\b/;
const SAFE =
  /\b(safe|harm|toxic|poison|hurt|ok|okay|bad|kill|affect|change|raise|lower|use|leach|dangerous|fine|good|suitable)\b/;

const gearIntent = (gear: readonly Gear[]): Intent | null => {
  if (gear.includes("co2")) return "co2";
  if (gear.includes("filter")) return "filter";
  if (gear.includes("heater")) return "heater";
  return gear.includes("light") ? "light" : null;
};

const ASKING = new Set(
  "what whats is are a an the do does mean meaning define explain in of aquarium tank term it by word fish keeping freshwater".split(
    " ",
  ),
);

/** True when a question holds nothing but the asking and words from the glossary: "what is a drop checker". */
function onlyTerms(text: string, terms: readonly GlossaryTerm[]): boolean {
  const named = new Set(
    terms
      .flatMap((g) => clean(g.term).split(/[^a-z0-9]+/))
      .flatMap((w) => [w, `${w}s`, w.replace(/s$/, "")]),
  );
  return (
    terms.length > 0 && text.split(/[^a-z0-9]+/).every((w) => !w || ASKING.has(w) || named.has(w))
  );
}

/** What a question asks for. The rules run in order and the first that applies decides. */
export function intentOf(q: Findings, design: TankDesign): Intent {
  const { text, animals, plants, materials, problems, gear, readings, wishes } = q;
  // "My shrimp keep climbing out" keeps nothing, and "get rid of" gets nothing.
  const plain = q.said.replace(/\bkeeps? (?=\w+ing\b)/g, "");
  const says = (pattern: RegExp): boolean => pattern.test(plain);
  const things = animals.length + plants.length;
  const specific = animals.some((a) => !a.generic);
  const kept =
    animals.some((a) => design.livestock.some((l) => l.speciesId === a.item.id && l.count > 0)) ||
    plants.some((p) => design.plants.some((d) => d.plantId === p.item.id && d.count > 0));
  const sick = says(SYMPTOM);
  const describes = animals.length > 0 && says(DESCRIBES) && !says(CAN);
  const wantsAdding = things > 0 && says(CAN) && says(ADD) && q.thing === null;
  const tested = Object.keys(readings).some((k) => k !== "tempC");
  const onlySettled = animals.length > 0 && q.settled.length === animals.length;
  // "My sword leaves are going see through" wants to know what is wrong, not whether swords would grow here.
  const plantIll =
    (plants.length > 0 || says(GREENERY)) &&
    says(PLANT_ILL) &&
    !says(ALGAE) &&
    !says(
      /^(what|which|any|best|good|recommend|suggest)\b(?!.*\b(wrong|cause|happen|why|do i do|do about|is)\b)/,
    ) &&
    !(says(CAN) && says(/\b(add|buy|get|put|use|grow)\b/) && !says(/\b(my|the) \w+/)) &&
    !says(/\beat(s|ing|en)?\b/);

  const rules: readonly (readonly [Intent, () => boolean])[] = [
    ["help", () => !/[a-z0-9]/.test(text)],
    [
      "help",
      () =>
        says(/^(hi|hello|hey|thanks|thank you|help|good (morning|evening))\b.{0,12}$/) ||
        says(/^what can (you|i) (do|ask)( you| here)?\s*\??$|\bhow (do|does) (you|this) work\b/),
    ],
    ["marine", () => !things && !materials.length && says(MARINE)],
    [
      "why",
      () =>
        says(/^(but |and )?(why|how come)( not| is that| so)?( then| though| exactly)?\s*\??$/) ||
        says(
          /^why (would|is|not|cant|wouldnt|shouldnt)( (it|that|this|they|he|she|i|be|so|not))*\s*\??$/,
        ),
    ],
    [
      "define",
      () =>
        says(/^(what|whats|define|meaning|explain)\b/) &&
        !things &&
        onlyTerms(text, q.terms) &&
        !problems.some((p) => text.includes(clean(p.name))),
    ],
    ["legal", () => (things > 0 && says(LAW)) || says(BUY_THERE)],
    [
      "medicine",
      () =>
        q.treatment !== null &&
        // A thing without an animal is judged as a material: "can I put lego in my tank".
        (q.treatment.kind !== "product" || (things > 0 && !says(HARDSCAPE))) &&
        says(/\b(can|could|should|may|do|does|is|are|will|would|safe|ok|okay)\b/),
    ],
    ["general", () => says(TOLD_IN_ARTICLES) && !problems.length && !tested],
    ["reading", () => !tested && !specific && says(OWN_WATER)],
    ["suggest-plants", () => wishes.tough === true],
    ["health", () => plantIll && !animals.length && !tested && !materials.length],
    // "Can I add fish to my shrimp tank" wants fish, and "plants in with my goldfish" wants plants.
    [
      "suggest-plants",
      () =>
        onlySettled && !plants.length && !sick && says(PLANTY) && (says(CAN) || says(RECOMMEND)),
    ],
    [
      "suggest",
      () =>
        onlySettled &&
        !plants.length &&
        !sick &&
        q.thing === null &&
        !says(/\bhow (many|much|often|long)\b|\bwhen\b|\beat\b/) &&
        says(WANTS_ANIMALS),
    ],
    ["suggest", () => !things && !sick && says(FIRST_FISH)],
    [
      "suggest",
      () => !sick && says(/^(what|which|best|good|any|recommend|suggest)\b.*\bclean ?up crew\b/),
    ],
    ["how-many", () => !things && !sick && says(ROOM_FOR_MORE)],
    // "Is 3 goldfish too many" is about the number, but "too many snails" is about a pest.
    ["how-many", () => animals.some((a) => a.count !== null) && says(/\btoo? many\b/)],
    ["temperature", () => !things && !sick && says(SET_HEATER)],
    ["care", () => !things && says(LIVELIEST)],
    [
      "compare",
      () => says(/\bdifference between\b|\bvs\b|\bversus\b|\bcompared?\b|\bbetter than\b/),
    ],
    [
      "swap",
      () =>
        things >= 2 &&
        !says(/\bwater\b/) &&
        says(/\b(replace|swap|switch|exchange|trade|instead of)\b/),
    ],
    ["status", () => !things && says(MESSIEST)],
    ["status", () => !things && says(WHO_GOES)],
    [
      "cycle",
      () =>
        !sick &&
        !says(PLANTY) &&
        (says(JUST_STARTED) || says(/\bsame day\b/)) &&
        says(/\badd\b|\bput .* in\b/) &&
        says(/\b(can|when|how (long|soon))\b/),
    ],
    ["cycle", () => !sick && !things && !tested && says(ADD_NOW) && says(LIVING)],
    ["suggest", () => !animals.length && says(OTHERS_IN)],
    // "How do I get more colour in my shrimp" wants no more shrimp.
    [
      "care",
      () =>
        animals.length === 1 &&
        !sick &&
        says(
          /^how (do|can|could|should) (i|we) (get|make|help)\b.*\b(more (colou?rs?|active)|colou?rs?|happy|happier|brighter|redder)\b/,
        ),
    ],
    ["lid", () => says(/^(can|could|do|does|will|would|might)\b.*\bjump( out)?\b/)],
    ["cycle", () => !sick && !things && !tested && says(ADD_ANY)],
    ["feeding", () => says(STOP_FEEDING)],
    ["cycle", () => !sick && !tested && animals.length > 0 && says(WHEN_TO_ADD)],
    // A number beside a test name is a result, unless it describes water for an animal: "can I keep discus at ph 8".
    // With a sick animal, only ammonia and nitrite say more than the signs do.
    [
      "reading",
      () =>
        tested &&
        !(wantsAdding && !sick) &&
        !(sick && readings.ammonia === undefined && readings.nitrite === undefined) &&
        !says(/\b(does|do) .* need\b/),
    ],
    [
      "water-change",
      () =>
        !sick &&
        says(
          /\bwater changes?\b|\bchang(e|ing) (the |my |out )?(tank )?water\b|\bwater\b.*\bchang|\bchang(e|ing) .*(%|percent|all|half|most) .*\bwater\b/,
        ) &&
        !says(/\bafter (a |the |my )?water change/),
    ],
    ["health", () => says(/\bget(ting)? rid of\b.*\bsnails\b.*\bwithout\b/)],
    [
      "remove",
      () =>
        says(
          /\b(remove|take out|took out|get rid of|rehome|re-home|give away|sell|lose|without the)\b/,
        ) &&
        (things > 0 || says(WHICH_ONE)) &&
        (kept || !things || !says(/\bget rid of\b/)) &&
        !says(ALGAE),
    ],
    [
      "how-many",
      () =>
        says(
          /\bhow many\b|\bhow much (room|space)\b|\bmax(imum)? (number|fish|amount|of)\b|\bhow big a (school|group|shoal)\b/,
        ) &&
        !plants.length &&
        (animals.length > 0 || says(/\b(fish|animals?|more)\b/)) &&
        !says(/\bfemales?\b.*\bmales?\b|\bmales?\b.*\bfemales?\b/) &&
        !says(/\bhow many (more )?(plants|watts?|hours?|times|litres|gallons|days?|weeks?)\b/),
    ],
    [
      "suggest",
      () =>
        animals.length === 1 &&
        says(/\b(tank ?mates?|go(es)? (well )?with|live with|keep with|with my)\b/) &&
        (says(/\b(what|which|good|best|suggest|recommend|any)\b/) ||
          (says(/\bmates?\b/) && !says(CAN))) &&
        !says(/\bplants?\b/),
    ],
    // "I have a betta. What else can I add?" and "what can I put with a betta" ask for company.
    [
      "suggest",
      () =>
        animals.length > 0 &&
        plants.length === 0 &&
        says(
          /\bwhat (else|fish|other (fish|animals?)) (can|could|should) i (add|put|keep|get|have)\b|\bwhat (can|could|should) i (add|put|keep|get) with\b/,
        ),
    ],
    [
      "together",
      () =>
        animals.length > 0 &&
        plants.length === 0 &&
        q.thing === null &&
        says(
          /\bcompatib|\blonel(y|iness)\b|\b(alone|on (its|his|her|their) own)\b|\bget (along|on)\b|\blive (with|together)\b|\btogether\b|\btank ?mates?\b|\bgo(es)? (well )?with\b|\bco-?exist|\bcohabit/,
        ),
    ],
    ["algae", () => says(/\b(eats?|graz\w*)\b/) && problems.some((p) => p.category === "algae")],
    ["health", () => sick && describes],
    [
      "together",
      () =>
        animals.length >= 2 &&
        says(
          /\b(eat|attack|fight|kill|nip|bother|bully|harass|chase|harm|hurt|safe|mix)\w*\b|\bsame (tank|water|temperature)\b/,
        ),
    ],
    [
      "suggest-plants",
      () =>
        !plants.length &&
        !sick &&
        says(PLANTY) &&
        says(RECOMMEND) &&
        (!animals.some((a) => !a.generic) || !says(/\b(for|with) (a |my )?(betta|fish)/)) &&
        !says(/\bplant ?safe\b|\bplanted\b|\beat (my |the )?plants\b|\bmelt/) &&
        (wishes.lowLight === true || !says(/\bneed\b.*\b(co2|light|soil|fertilis)/)) &&
        !says(/\b(substrate|soil|fertiliser|light|lights) (is|are|should|do|does|for)\b/),
    ],
    // "Can I add a red plant" asks which one.
    [
      "suggest-plants",
      () =>
        !things &&
        says(/\bi (add|get|buy|have|put|plant|grow)\b.{0,30}\bplants?\b/) &&
        (wishes.colour ?? wishes.placement ?? wishes.form ?? wishes.easy) !== undefined,
    ],
    ["add", () => animals.some((a) => a.count !== null) && says(WHAT_ABOUT) && !sick],
    ["feeding", () => animals.length > 0 && says(/^what (do|does|should|can|will)\b.*\beat$/)],
    // "Can goldfish eat duckweed". "Will they eat my plants" is about the harm.
    [
      "feeding",
      () =>
        animals.length === 1 &&
        says(/^(can|could|do|does|will|would|should|may|might) (?!i\b|we\b).*\beats?\b/) &&
        !says(/\beats? (my|the|other|each|its|their|his|her|them|it)\b/) &&
        !says(ALGAE),
    ],
    ["suggest", () => wishes.unheated === true && says(/^(what|which|any)\b/) && says(LIVING)],
    [
      "suggest",
      () =>
        !specific &&
        !sick &&
        !(animals.length > 0 && says(/\bneeds?\b/)) &&
        !gear.some((g) => g !== "food") &&
        !says(
          /\b(substrate|food|feed|temperature|size tank|tank size|wood|rock|stone|sand|gravel|soil|parameters?|water (quality|values?|chemistry)|ph|gh|kh|hardness|nitrate)\b/,
        ) &&
        ((says(RECOMMEND) &&
          (says(LIVING) || animals.length > 0) &&
          !says(/\blongest\b/) &&
          !says(/\b(what|which) (is|are) (a|the)? ?(\w+ )?(eater|dweller)s?\b$/)) ||
          says(/\balgae eaters?\b/)) &&
        !says(/\bplants? (are|is|keeps?) floating\b/) &&
        !says(/\bis (that|it|this)\b|\bwrong\b|\bproblems?\b|\bhappen/),
    ],
    [
      "suggest",
      () =>
        !specific &&
        says(
          /\b(what|which|something|anything|fish|snails?|shrimps?|animals?)\b.*\b(eats?|cleans?|controls?|helps?)\b.*\b(algae|snails?|glass)\b/,
        ),
    ],
    ["cost", () => !things && says(SHOPPING)],
    [
      "cost",
      () =>
        (says(PRICE) ||
          says(/\bhow much (is|are|would|will|do|does)\b/) ||
          (says(/\bbudget\b|\bcheaper\b/) && !things)) &&
        !says(
          /\bhow much (light|water|food|sand|gravel|soil|substrate|flow|space|room|co2|salt)\b|\bweigh/,
        ) &&
        // "How much does a betta eat?" asks for a portion, "how much does feeding a betta cost?" for a price.
        !(says(/\bhow much\b.*\b(eats?|feed)\b/) && !says(PRICE)),
    ],
    [
      "cycle",
      () =>
        !sick &&
        !animals.some((a) => !a.generic) &&
        // Plants need not wait for the filter, and a second filter does not grow bacteria sooner.
        !plants.length &&
        !says(/\b(second|two|another|extra|bigger|stronger) filters?\b/) &&
        (says(
          /\bhow long\b.*\b(until|till|before)\b.*\b(safe|ready|ok|okay)\b(?!.*\b(medicine|treat\w*|bag)\b)/,
        ) ||
          says(/\b(cycle|cycled|cycling)\b|\b(what|which) order\b|\bhow long\b.*\bset ?up\b/) ||
          (says(/\b(when|how (long|soon)|too (soon|early)|ready|wait)\b/) &&
            says(/\b(add|stock|fish|animals?)\b/) &&
            !says(
              /\b(live|power cut|without food|bag|holiday|vacation|away|quarantine|acclimat|feed|last)/,
            ))),
    ],
    [
      "algae",
      () => says(ALGAE) && !materials.length && !wantsAdding && !(things > 0 && says(/\beats?\b/)),
    ],
    ["health", () => says(WATER_LOOKS) || (sick && !wantsAdding)],
    // Several pests are animals people also keep, so a name alone is not a problem.
    [
      "health",
      () =>
        problems.length > 0 &&
        !wantsAdding &&
        !(things > 0 && problems.every((p) => isAlso(p, animals))),
    ],
    ["compare", () => things >= 2 && says(/\bor\b|\bbetter\b/)],
    [
      "feeding",
      () =>
        says(
          /\b(over|under)?(feed|feeding|foods?|diet|fed)\b|\bwhat\b.*\beat\b|\bhow (often|much)\b.*\beat\b/,
        ) && !(animals.length >= 2 && says(/\b(will|would)\b/)),
    ],
    [
      "parameter",
      () =>
        !materials.length &&
        !says(HARDSCAPE) &&
        says(
          /\b(raise|lower|increase|reduce|make|drop)\b.*\b(ph|gh|kh|hardness|water (hard|soft)(er)?)\b/,
        ),
    ],
    // "Is my tank big enough for my betta" asks about the one that lives there.
    [
      "care",
      () => animals.length === 1 && onlySettled && says(/\b(big|large) enough\b|\btoo small\b/),
    ],
    [
      "add",
      () =>
        animals.length > 0 &&
        says(
          /\b(big|large) enough\b|\btoo small\b|\b(tank|aquarium|gallons?|litres?)\b.*\benough\b/,
        ),
    ],
    [
      "care",
      () =>
        !specific &&
        says(/\b(fish|animals?|pets?)\b.*\b(live|lives|living|life|lifespan)\b/) &&
        says(/\b(how (long|old)|longest|lifespan)\b/) &&
        !says(/\bwithout\b|\bpower\b/),
    ],
    // "Can a betta live in a bowl" is about the least it needs, not about this tank.
    [
      "care",
      () =>
        animals.length === 1 &&
        says(
          /\b(bowl|vase|jar|size tank|tank size|(smallest|minimum|least) (size )?(tank|aquarium))\b/,
        ),
    ],
    [
      "care",
      () =>
        animals.length === 1 &&
        !says(WHAT_ABOUT) &&
        !says(/\bheaters?\b|\bfilters?\b|\bco2\b/) &&
        !(says(ADD) && says(CAN) && !says(/\bneed\b/)) &&
        says(
          /\b(breed|breeding|spawn|babies|baby|fry|pregnant|eggs?|males?|females?|sex|sexing|gender|apart|how (big|large|long|old|hard|active|aggressive|fast|lively|calm)|size|lifespan|live for|grow|look after|care|about|need|like|prefer|aggressive|peaceful|difficult|easy|hard|noisy|jump|scientific|where|come from|native|nocturnal|temperature|temp|ph|gh|kh|hardness)\b/,
        ),
    ],
    [
      "substrate",
      () =>
        (says(/\b(substrate|aqua soil|soil|gravel|sand|dirt(ed)?)\b/) ||
          (things > 0 && materials.some((m) => m.type === "substrate"))) &&
        !says(/\btest\b/) &&
        !(plants.length > 0 && !says(RECOMMEND)) &&
        !(materials.length === 1 && !things && says(/\b(raise|lower|affect|leach)\b/)),
    ],
    ["compare", () => !things && materials.length >= 2 && says(/\bor\b|\bbetter\b/)],
    ["lid", () => gear.includes("lid") && !sick],
    [
      "air",
      () => gear.includes("air") && !sick && says(CAN) && !says(/\b(ph|gh|kh|hardness|quiet)\b/),
    ],
    ["general", () => gear.includes("air") && !sick && says(CAN)],
    [
      "material",
      () =>
        materials.length > 0 &&
        !says(/\bplants? .*\bneed\b/) &&
        (!things || (says(SAFE) && !wantsAdding)),
    ],
    ["material", () => !things && says(HARDSCAPE) && (says(SAFE) || says(/\b(put|place|add)\b/))],
    // "Low light plants without CO2" is about plants, not about light or CO2.
    [
      "suggest-plants",
      () =>
        !things &&
        says(PLANTY) &&
        Boolean(
          wishes.lowLight ?? wishes.placement ?? wishes.form ?? wishes.easy ?? wishes.cheap,
        ) &&
        text.split(" ").length < 8,
    ],
    [
      gearIntent(gear) ?? "general",
      () =>
        gearIntent(gear) !== null &&
        !(plants.length > 0 && !animals.length) &&
        (!wantsAdding || says(/\bneed\b/)),
    ],
    [
      "temperature",
      () =>
        (says(/\b(temperature|temp|degrees|warm(er)?|cold(er)?|cool(er)?|heat|hot|unheated)\b/) ||
          readings.tempC !== undefined) &&
        !wantsAdding,
    ],
    [
      "parameter",
      () =>
        !wantsAdding &&
        says(
          /\b(ph|gh|kh|hardness|alkalin\w*|acidic|parameters?|nitrates?|nitrites?|ammonia|tds|water (chemistry|quality|values?))\b|\b(water|tap)\b.*\b(hard|soft)(er|en)?\b|\b(hard|soft)(er|en)? (the |my )?(tap )?water\b/,
        ),
    ],
    ["plant", () => plants.length > 0 && !animals.length],
    [
      "tank",
      () =>
        !things &&
        says(
          /\b(how (big|large|heavy|tall|deep|long|much water|many (litres?|gallons?|l))|weighs?|weight|volume|capacity|dimensions?)\b/,
        ) &&
        says(/\b(my|the|this|a) (tank|aquarium|stand)\b|\bweigh/),
    ],
    [
      "tank",
      () =>
        !things &&
        says(
          /\b(floor|shelf|desk|table|stand)\b.*\b(hold|support|strong|take|carry|cope)\b|\bhold\b.*\b(tank|aquarium|it)\b/,
        ),
    ],
    ["tasks", () => !things && says(TIME_IT_TAKES)],
    [
      "status",
      () =>
        !things &&
        says(
          /\bover ?stock|\bunder ?stock|\bhow (stocked|full)\b|\bstocking level\b|\btoo many fish\b|\b(is|hows|how is|check|rate|review) my (tank|setup|aquarium)\b|\bwrong with\b|\banything wrong\b|\bany (problems|issues)\b|\bwhats wrong\b/,
        ),
    ],
    [
      "tasks",
      () =>
        !things &&
        says(
          /\bwhat (do|should) i (need to )?do\b|\bto ?do list\b|\b(jobs?|tasks?|schedule|routine|maintenance|chores?|this week|today)\b/,
        ),
    ],
    [
      "together",
      () => animals.length >= 2 && !plants.length && says(/\bwith\b/) && !says(/\b(add|buy|get)\b/),
    ],
    // "Why does my cory dash to the surface" describes behaviour.
    ["health", () => animals.length > 0 && says(/^why (is|are|does|do|did|has|have|wont)\b/)],
    ["health", () => describes],
    ["general", () => animals.length > 0 && says(/\bsafe (for|with)\b/)],
    // "Are trumpet snails good or bad" asks about them. "Is a pleco ok" asks for one.
    [
      "care",
      () =>
        animals.length === 1 &&
        says(/^(how|why|what|where|when|which|do|does|are|is)\b/) &&
        !says(/\b(ok|okay|fine|suitable|possible|good (idea|choice|fit|for (my|this)))\b/) &&
        !says(CAN_HAVE) &&
        !says(WHAT_ABOUT),
    ],
    // "Betta fins are ripped" says more than a name, and proposes nothing.
    [
      "health",
      () =>
        animals.length > 0 &&
        !says(ADD) &&
        !says(CAN) &&
        !says(WHAT_ABOUT) &&
        restOf(text, animals).length > 1,
    ],
    // "Can cardinals see in the dark" is about them, and "can cardinals go in" about this tank.
    [
      "care",
      () =>
        animals.length > 0 &&
        q.thing === null &&
        says(/^(can|could|do|does|did|will|would|are|is)\b/) &&
        !says(/\b(i|we|you)\b/) &&
        (says(GETS) || !(says(ADD) || says(PROPOSES))) &&
        restOf(text, animals).length > 1,
    ],
    ["add", () => animals.length > 0 && q.thing === null && !says(/\bget rid\b/)],
    // "A cheap schooling fish", with no question around it.
    [
      "suggest",
      () =>
        !plants.length &&
        !sick &&
        !gear.length &&
        says(/\b(fish|snails?|shrimps?|animals?|centrepiece)\b/) &&
        traitsIn(wishes) > 0 &&
        !says(/^(how|why|when|where|do|does)\b/) &&
        text.split(" ").length < 9,
    ],
    ["plant", () => plants.length > 0],
  ];
  return rules.find(([, applies]) => applies())?.[0] ?? "general";
}

const FILLERS = new Set(
  "a an the my some few more another and or with of for in to this please tank aquarium litre litres gallon gallons fish".split(
    " ",
  ),
);

/** What a question says besides the names in it. */
const restOf = (text: string, animals: readonly Named<Species>[]): string[] =>
  animals
    .reduce((t, a) => t.replace(a.text, ""), text)
    .split(/[^a-z]+/)
    .filter((w) => w.length > 1 && !FILLERS.has(w));

/** How many qualities were asked for, not counting the kind of animal. */
const traitsIn = ({ kind: _kind, ...traits }: Wishes): number =>
  Object.values(traits).filter((x) => x !== undefined).length;

/** "Malaysian trumpet snails" are both a pest and a species. */
const isAlso = (problem: Problem, animals: readonly Named<Species>[]): boolean =>
  animals.some((a) => [problem.name, ...problem.aliases].some((n) => clean(n).includes(a.text)));
