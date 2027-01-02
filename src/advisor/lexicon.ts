import type { Kb } from "../data/kb";
import { editDistance, singular, terms, words } from "../data/names";
import type { Equipment, GlossaryTerm, Material, Problem } from "../data/schema";
import { PhraseIndex, PLACES } from "./language";

/**
 * Names of everything that is not an animal or a plant, and the words the library uses. Built from the knowledge base on
 * first use and kept for as long as that knowledge base is.
 */
export interface Lexicon {
  materials: PhraseIndex<Material>;
  problems: PhraseIndex<Problem>;
  glossary: PhraseIndex<GlossaryTerm>;
  /** Ids of animals and plants the library also lists as a pest. People ask how to be rid of them, not where to buy them. */
  pests: ReadonlySet<string>;
  /** Whether a word is English or in the library, so that it is no slip in another. */
  knows(word: string): boolean;
  /** Fixes slips in names and in ordinary words, and reports the words that nothing explains. */
  correct(text: string): Corrected;
}

interface Corrected {
  text: string;
  /** Words that were changed, in the form used for matching. */
  guessed: ReadonlySet<string>;
  /** Words that are neither English nor in the library, and not close to anything that is. */
  unknown: readonly string[];
}

/** Terms that questions are about. A slip in one of these changes what is being asked. */
const CORE = words(
  "ammonia nitrite nitrate temperature substrate gravel heater filter filtration canister sponge aquarium hardness acidic alkaline chlorine chloramine conditioner dechlorinator cycling cycled stocking stocked overstocked bioload compatible compatibility aggressive peaceful territorial schooling breeding breed feeding quarantine acclimate disease fungus parasite medication treatment symptoms gasping surface cloudy algae fertiliser carpeting floating foreground background midground driftwood aquascape hardscape community tropical freshwater brackish gallon litre degrees celsius fahrenheit weekly monthly electricity budget expensive equipment maintenance recommend suggest bottom dweller colourful bicarbonate oxygen carbon dioxide injected photoperiod",
);

const EVERYDAY =
  "a able about above abroad absolutely actually add added adding adopt adopted adorable affect afford affordable afforded afraid africa after afterwards again against ago ahead aint air aircon airport album all almost alone along already also alum always am amazing amount an and anger angry annoy annoyed annoying another anus any anymore anyone anything anyway apart apartment are area arent argue around arriving as ask asleep at attack attacking aunt auto available average avoid awake away baby babysitter back backdrop backup bacon bad badly bag bald ballooned bang banged barber bargain barking barn basi basically basketball bath battle be beak beating beautifully because become bedding bedtime been beer before behaving behind being believe belly beloved below bench bending best better between big bigger biggest birthday bit bite biting bitter black blackish blame blanch bled blender blinding blink blister blisters block blond blood blossom blown blue blur blurred boarding body boil boiled bold boots bored boring born borrow borrowed boss bought bowl bowling box boy bracing braided bread break breakfast breath breathless brightest bring broken bronzed broom brother brought brown browner browny brunch brushed brushing bubbler bubbly buck bucket buddies buddy budge budget build bully bumpy buoyant burned burnt burst bushy busy but butt butter buy buying buzzing by cafe cage cake call came can cannot cant canteen canva care careful cargo cart carton cartoon case cash cat caudal cause cave caved chair change changed changes changing chapter charged charger cheap cheaper cheapest check checkup cheer cheered cheese chemical chess chest chewing chicken child chilled chilling chilly chimney chlorine choice choked choose chopped chose chunk clamping clap clarify classroom clean cleaned cleaner cleanest cleaning cleanup clear cleared clearer cleaver clever clicked clicking climb climbed clinging clogging close closet closing clothes clothing cloud cloudier clown cocktail coin cola colander cold collide coma comb come comes coming command comment common compare compass completely concert conditions conflict consider consist contagious convince cook cookie cool cope corn corner correct cost costs costume cosy cottage could couldnt counted countertop couple courage course cousin cover covered cower cracker cracking crackle craigslist crammed crane cranked crap crash crashed crashes crashing crawled crazy creak creamy cremate crew cricket crinkle crispy critter critters croaked cropped crossed crud crumbs crunchy crusty curable curling current currently curry curvy cut cute cuter cyclist daily dairy damage dance dancing dane dangerous dangling dare daring dark darkened darker darn date day daylight days daytime dead deal dealing dear death deceased decide decision decorate decoration dedicate deep definitely deliver dentist depend depth describe dessert devoured dice did didnt die died dies difference different difficult dig diner dinner dirtier dirtiest dirty discount discuss disgust dive do doable does doesnt dog doing doll donate donated done dont dose double doubled doubt down downstairs dragged drain drained draining drank drawers dread dreaded drill drink dripped driver driving drooping drop dropped dropping drops drown drowning dry due dumb dunno during dusk dusting dying each eager earlier early earned earring easier easiest easily easter easy eat eaten eating eats ebay edge edit effect egg eggs eighty either elderly elect electric else emotion emptied empty emptying end endless enough entire enuf especially etc even evening ever everest every everyone everything everywhere exactly example except excited exhausted expect expense expire explain explanation exploded exploding extensive extra eye eyes face facebook fact faece fainted fairground faked fall falling fame family fantasy far fare farmer fart fascinate fast fasted faster fat fate father favourite feathery feed feel feeling feels female fertile festival few fiddle fight fighting fights figure fill filming filmy filth filthy fin find fine fined finish first fished fishy fit fits fix flap flapped flapping flare flares flaring flashed flask flat flatmate flatter flavour flaw flew flicker flickers flight flights fling flipped floated flooding floor flop flopped flopping flops flour flow flushed flute flutter foaming foamy folding folks follow food foods for forehead forever forget forgetful forgetting forgot formed fortnight forty forum found four fragile fraying free fresh fresher friday fridge friend friends fringe from front frost froth frothy fryer frying full fun funny furry further furunculosi fuss ganging gap gaping garage gassing gave general genius gentle get gets getting ghostly gift gifted girl give given glare glass gloss glossy glowing glue go gobbled goes going gone good google googled gorgeous got gotta grabbing gradually gran grand grandad granddaughter grandma grandpa grandson granny granulate granuloma grasp grassy grave grazed greasy great greed greedy green greenish greet greeting greyish grill grin grinder groaning gross grossed grossing ground group grouped grow growing grown grows growth guess guessing guide gumtree gunk gush gushing hack had hadnt hairspray half hall hammer hammock hand hang happen happened happening happens happily happy harassed harassing hard harder hardiest hardly harm harmful harry has hasnt hassling hatching hate have havent having he head headstand health healthier healthiest healthy hear heard heat heaved heavier heaviest heavy height hell hello help her herd here heron hexagon hey hi hidden hide hideout hideouts hides hidey hiding high higher him his hissing historic hit hold holiday holy home honest hoop hoover hoovering hope hopefully hot hour hours house housemate how however huge hungry hurry hurt husband hygrometer hype i icon id idea ideal if ignored ignoring ikea ill illegal im imagine important in inch inches include including increase indoor infecting infested inflate inflated info ingested inherit inherited inside inspection instant instead intention interrupt intestine into introduce invented invention invisible is isnt issue it its itself ive jamming job joke jolly juice jump jumped jumping just juwel keel keen keep keeper keeping keeps kept keys kicking kid kidding kids kill killed killing kills kind kinda kinds kitten know knows label lacking lamb lame lamp landlord lane lanky laptop large larger last late later laundry layer laziest lazy leached leaching lead leaf leafy leaky leaned leaning leap leaped leapt learn learning leash least leave leaves leaving lecture left lend length lent less let lethargic level levels lick licking lid lied life light lightbulb lighter lights like likely lima limp limping line lisa list literally little live lived lives livid living loaf local lock locking logs loneliness long longer longest longing look looking looks lorry lose losing lost lot lots loud louder love lovely lover low lower lowest luck lucky lumpy lunch lung lurking lying made maggot main make makes making male mall mama man manager mane mangled manky many march mare marketplace marriage married marry mashed match mate mated mates math matter max maxed maximum may maybe mayor me mean means measure medal medicine medium meet melafix mental mention messier messiest metal mice microworm middle might mile mill mind mine minimal minimum mint minute minutes miss missing mission mistake mix mixed mixer mole mona money monster month months moody moonlight mopping moral more morning mossy most mostly mother mouth move moved mover movers moving much mucky mum munch munching murky music musical must mustnt my myself myth nail name napping narrower nasty natural natured near nearly need needed neednt needs neither nephew nervous never new next nibbled nibbling nice nicer nicest niece night nighttime no nobody none noon nope nor normal normally nostril nosy not note nothing notice noticed now number numbers nursery obese of off offline often oh oil ok okay old older on once one only onto open opinion option options or oral orange order ordered ordering organise ostracode other others ounce our out outlive outside oven over overbreeding overcome overdone overdosed overreacting overstock overweight own owner package packaged pain pained painless paint painting pair palm pals panic panicking pant panting paraguard param pardon part partner parts party passive past pay peach peasant pecked pecking pension people per perched perfect perhaps perished person pet petco petsmart phone pick picked picky picture piece pieces pierced pimple pinhead pint pirate pitch pitting pizza place placing plagued plan plane planning planter plastic play playing please plenty plump pocket poet point pointed pointy poisoned pollen ponder pooed poof pooing poor poos popping porch pork possible possibly post poster pot potatoe potted potty pour poured pouring powdery power pray prefer pregnant preowned prettier prettiest pretty prevent price pricey printer prize probably problem problems product proper properly puffed puffing puke pull pump pumping puppy purple push put putting quarantined question questions quick quickly quiet quietest quite race racing rack racket radical raffle raise ran rather reach reacting read ready real realise realised really reason reasonable recently reception receptionist reckon recognise recognize recommending red reddit reduce reek refill refilled refilling refund regular regularly relation relatively remind reminded remote remove removed removing rentals rented repeat replace report rescue rescued rest restaurant result results return returned reusing right rinse riot ripped rise risk robber robbery robot rock rocked role romance rome roof room roommate rounder rub rubbed rubbing rubbish rude rugby ruined ruining ruler run running rush rushed rushing russia russian rusting sadness safe safely safer safest said sailing salon salvage same sand sank santa sausage save saw say says scab scaling scalp scam scammed scan scape scared scarred scary school scientist scooped scooting scraping scratch scratched scratches scream screamed screw script scummy searched seat second secondhand secured security see seem seems seen seep seizing selfish sell selling send sense separate separated seriously servant serving set sets seventy several severely sewer shading shady shake shall shame shard share sharpen shattered shave shaved she shes shifted shimmer shimmy shimmying shining shiny shirt shiver shivering shocker shone shook shooting shop shore short shorter shortest shot should shouldnt shout shouted show shower shred shredded shuttle shy sibling sick sickly side sided sides sign signature signs silicone sill similar simple simpler simplest since sing singing single sister sit sits situated size sized sizes skate skilled skimming skint skip skipped skull slacking slam slamming slapped slave sleep sleeping slipped slit sliver sloshing slow slowly slug slurping smacked small smaller smallest smashed smashing smell smelled smelling smile smoked smoking smoky smoother snapped snatching snipped snot snowy so sofa soft softened sold solo some someone something sometimes soon sorry sort sorta sorting soul sound space spacious spare sparking sparkle sparkly spasming spat spawned speaking special speckle sped speeding spend spending spicy spiderwood spiked spiking spill spilled spilt spiralling spite splash splashed splashing splashy spoiled spoiling spoke spongy spook spooked spooned sport spot spots sprinkle sprinkled squeaky stab stacked stacking stake stalking stalling stamp stand stare stared starfish staring start started starting starvation starving stay stays steak steal stealing steeped steer stemmed step steps stick sticker sticking stiffly still stink stinking stinks stinky stock stole stomach stop stopped store stove straighten strange strangled streaky streamer stress stressed stressing stretching stripped stroked stroking strong struck stuck studio stuffed stuffing stumped stung stunk stunning sublime submissive such sudden suddenly suggestion suicide suitable suited sulk sulking summer sun sunday sunk superb supper supply suppose supposed sure surfaced surgeon surprise survive survived surviving swan swap swapped swarming sweater swelled swiftly swim swimming swims swirling switch swore syphon syphoning tablespoon take taken takes taking tale talk talking tall tame tang tank tanks tap tape task taxi teach teacher team teenager television tell telling temp tempted ten tenant term terms test tested testing tests text than thank thanks that thats the their them themselves then therapy there these they theyre thick thickly thin thing things think third this those though thought threadlike three threw through throw tick ticking tide till time times tinge tingled tiny tip tired title to today toddler together toilet told tomato tomorrow tonight too took top tore tortoise total totally touch touching towards toy traded trailer trained tread treasure treat tremble trench tried tripped trouble trough truck true trust try trying tufty tummy tuna turn turned twice twirling twitchy two type typed types ugly uncle under undergo understand underweight unfertilised unhappy unless until up upgrade uprooting upset upside us use used useful using usual usually vacation vacuuming value vanished various vase velvety very via victory visible visit vivid volcanoe wage wait waiter waking walmart wander want wanted wanting wants warm warmer was wash washed wasnt wasted watch water watering way ways we weak wearing wedding week weekend weeks weigh weight weighted weird well went were werent what whatever whats when where whether which while whine whisper whistle whistling white whitening whiter who whole whose why wide wider width wife wiggled wigglers wiggling will wilt wilting window windowsill wing winter wipeout wise wish witch with within without wive wobble wobbling wobbly woke wont wood wooden woolly word words work working works world worming wormy worried worry worse worst worth would wouldnt wounded writing wrong year years yellow yellowy yes yesterday yet yoga you young younger youngest your youre yours yourself youtube yucky zapped zooming";

const lexicons = new WeakMap<Kb, Lexicon>();

export function lexiconFor(kb: Kb): Lexicon {
  let lexicon = lexicons.get(kb);
  if (!lexicon) {
    lexicon = build(kb);
    lexicons.set(kb, lexicon);
  }
  return lexicon;
}

/** Letters a slip may touch. Short words are left alone: "gh" and "kh" are one letter apart. */
const slips = (word: string): number => (word.length >= 7 ? 2 : word.length >= 4 ? 1 : 0);

/** What a name lists, one by one: "gypsum" for "Gypsum, alabaster and selenite", "peat" for "Aquarium peat". */
const partsOf = (name: string): string[] =>
  name
    .replace(/^aquarium /i, "")
    .split(/, | and /)
    .filter((part) => !/\d|^other\b/.test(part));

function build(kb: Kb): Lexicon {
  const materials = new PhraseIndex<Material>();
  for (const m of kb.materials) {
    materials.add(m.name, m, 2);
    for (const alias of m.aliases) materials.add(alias, m, 1);
    for (const part of partsOf(m.name)) materials.add(part, m);
  }
  const problems = new PhraseIndex<Problem>();
  for (const p of kb.problems) {
    // "Ich (white spot disease)" is known by both names.
    problems.add(p.name.replace(/\([^)]*\)/g, ""), p, 3);
    for (const [, inside] of p.name.matchAll(/\(([^)]*)\)/g)) problems.add(inside, p, 2);
    for (const alias of p.aliases) problems.add(alias, p, 1);
  }
  const glossary = new PhraseIndex<GlossaryTerm>();
  for (const g of kb.glossary) {
    glossary.add(g.term.replace(/\([^)]*\)/g, ""), g, 2);
    for (const [, inside] of g.term.matchAll(/\(([^)]*)\)/g)) glossary.add(inside, g, 1);
  }

  const pestNames = new Set(
    kb.problems
      .filter((p) => p.category === "pest")
      .flatMap((p) => [p.name, ...p.aliases])
      .map((name) => words(name).join(" ")),
  );
  const pests = new Set(
    [...kb.species, ...kb.plants]
      .filter((s) =>
        [s.name, ...s.aliases].some((name) => {
          const key = words(name).join(" ");
          return pestNames.has(key) || pestNames.has(`${key} takeover`) || /\bpest\b/.test(key);
        }),
      )
      .map((s) => s.id),
  );

  const known = new Set<string>([...CORE, ...EVERYDAY.split(" ").map(singular), ...PLACES]);
  const learn = (...texts: readonly string[]): void => {
    for (const text of texts) for (const w of words(text)) known.add(w);
  };
  /** Words worth correcting to, with how many names use each. */
  const targets = new Map<string, number>(CORE.map((w) => [w, 50]));
  const target = (...texts: readonly string[]): void => {
    learn(...texts);
    for (const text of texts)
      for (const w of terms(text)) if (w.length > 3) targets.set(w, (targets.get(w) ?? 0) + 1);
  };
  for (const s of kb.species) target(s.name, s.scientific, ...s.aliases, ...s.varieties);
  for (const p of kb.plants) target(p.name, p.scientific, ...p.aliases);
  for (const m of kb.materials) target(m.name);
  for (const p of kb.problems) target(p.name);
  for (const m of kb.materials) learn(m.name, ...m.aliases, m.bestFor, m.avoidWhen, m.prep);
  for (const e of kb.equipment) learn(e.name, e.summary, e.bestFor, e.sizing);
  for (const p of kb.problems)
    learn(p.name, ...p.aliases, ...p.signs, p.cause, p.treatment, ...p.firstSteps);
  for (const g of kb.glossary) learn(g.term, g.definition);
  for (const a of kb.articles)
    learn(a.title, a.summary, ...a.tags, ...a.questions, ...a.sections.map((s) => s.body));

  const closest = (word: string): string | null => {
    let best: string | null = null;
    let distance = slips(word);
    let uses = 0;
    for (const [candidate, count] of targets) {
      if (candidate[0] !== word[0]) continue;
      const d = editDistance(word, candidate, distance);
      if (d < distance || (d === distance && count > uses)) {
        best = candidate;
        distance = d;
        uses = count;
      }
    }
    return best;
  };

  return {
    materials,
    problems,
    glossary,
    pests,
    knows: (word) => known.has(word) || known.has(singular(word)),
    correct(text) {
      const guessed = new Set<string>();
      const unknown: string[] = [];
      const fixed = text.replace(/[a-z]{4,}/g, (word) => {
        const base = singular(word);
        if (known.has(base) || known.has(word)) return word;
        const better = closest(base);
        if (better) guessed.add(better);
        else unknown.push(word);
        return better ?? word;
      });
      return { text: fixed, guessed, unknown };
    },
  };
}

/** The equipment a question can be about, by family. */
export type Gear =
  | "filter"
  | "heater"
  | "light"
  | "co2"
  | "air"
  | "lid"
  | "chiller"
  | "sterilizer"
  | "test"
  | "conditioner"
  | "fertiliser"
  | "food";

const GEAR: readonly (readonly [Gear, RegExp])[] = [
  [
    "filter",
    /\bfilters?\b|\bfiltration\b|\bcanisters?\b|\bhob\b|\bhang on (the )?back|\bsponge filter|\bmatten|\bsumps?\b|\bfilter media\b|\bturnover\b|\bflow\b|\b(the|strong|much|fast) current\b/,
  ],
  ["heater", /\bheaters?\b|\bheating\b|\bwatts?\b(?!.*\blight)/],
  ["light", /\blights?\b|\blighting\b|\blamps?\b|\bleds?\b|\bphotoperiod\b|\bpar\b|\blumens?\b/],
  ["co2", /\bco2\b|\bcarbon dioxide\b|\bdrop checker|\bliquid carbon\b/],
  ["air", /\bair ?stones?\b|\bbubblers?\b|\bair ?pumps?\b|\baerat/],
  ["lid", /\blids?\b|\bcover glass\b|\bhoods?\b/],
  ["chiller", /\bchillers?\b|\bcooling fans?\b/],
  ["sterilizer", /\buv\b/],
  ["test", /\btest (kits?|strips?)\b/],
  ["conditioner", /\bconditioners?\b|\bdechlorinat|\bbottled bacteria\b/],
  ["fertiliser", /\bfertilis|\broot tabs?\b/],
  ["food", /\bflakes?\b|\bpellets?\b|\bwafers?\b|\bfrozen food|\bbloodworms?\b/],
];

export const gearIn = (text: string): Gear[] =>
  GEAR.filter(([, pattern]) => pattern.test(text)).map(([gear]) => gear);

export const equipmentOf = (kb: Kb, category: Equipment["category"]): Equipment[] =>
  kb.equipment.filter((e) => e.category === category);
