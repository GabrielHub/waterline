import type { Kb } from "../data/kb";
import { words } from "../data/names";
import type { Article, Problem } from "../data/schema";
import { tidy } from "./context";

/** Finds the part of the library's articles that answers a question, down to single sentences. */

interface Unit {
  text: string;
  words: ReadonlySet<string>;
  section: number;
  /** A point of a list, which makes sense on its own. */
  bullet: boolean;
}

interface Indexed {
  article: Article;
  units: Unit[];
  title: ReadonlySet<string>;
  headings: ReadonlySet<string>[];
  questions: { words: ReadonlySet<string>; telling: readonly string[] }[];
  /** Title, tags and summary. */
  about: ReadonlySet<string>;
}

interface Library {
  articles: Indexed[];
  /** Rare words say more about what a question is about than common ones. */
  weight: (word: string) => number;
}

export interface Passage {
  article: Article;
  /** 0 to about 1. How much of the question the article covers. */
  score: number;
  /** 0 to 1. How close the question is to one that the article says it answers. */
  asked: number;
  /** The heading the points come from. */
  heading: string;
  /** True when the first point covers most of the question by itself. */
  direct: boolean;
  points: string[];
}

/** `asked` at or above this means the article lists the same question, give or take a word. */
export const SAME_QUESTION = 0.7;

const libraries = new WeakMap<Kb, Library>();

/** Words without their endings, so that "swimming" finds "swims" and "acclimate" finds "acclimation". */
const stems = (text: string): string[] =>
  words(text).map((w) =>
    w
      .replace(/(?<=...)(ing|ers?|ed|es|e|s)$/, "")
      .replace(/([b-df-hj-np-tv-z])\1$/, "$1")
      .slice(0, 6),
  );

/** Sentences that make no sense without the one before them. */
const LEANING =
  /^(that|this|these|those|it|its|they|their|then|so|but|and|also|both|either|neither|another|otherwise|instead|the same|each (stop|one)|some (of them|arrive))\b|\b(therefore|as well|too)\b|\bbetween those\b/i;

/** Splits a paragraph into sentences. A bare number, as in "Step 1.", stays with what follows it. */
function sentencesOf(paragraph: string): string[] {
  const parts = paragraph.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]+(?=\s|$)/g) ?? [paragraph];
  return parts.reduce<string[]>((out, part) => {
    const last = out.at(-1);
    if (last !== undefined && last.length < 12) out[out.length - 1] = `${last} ${part.trim()}`;
    else out.push(part.trim());
    return out;
  }, []);
}

/** A paragraph as points that can each stand alone: a sentence, with those that lean on it. */
const claimsOf = (paragraph: string): string[] =>
  sentencesOf(paragraph).reduce<string[]>((out, sentence) => {
    const last = out.at(-1);
    if (last !== undefined && LEANING.test(sentence)) out[out.length - 1] = `${last} ${sentence}`;
    else out.push(sentence);
    return out;
  }, []);

function unitsOf(article: Article): Unit[] {
  return article.sections.flatMap(({ body }, section) =>
    body.split(/\n+/).flatMap((line) => {
      const bullet = /^\s*(?:[-*]|\d+[.)])\s+/.test(line);
      const text = line.replace(/^\s*(?:[-*]|\d+[.)])\s+/, "").trim();
      if (!text) return [];
      return (bullet ? [text] : claimsOf(text)).map((unit) => ({
        text: unit,
        words: new Set(stems(unit)),
        section,
        bullet,
      }));
    }),
  );
}

function libraryOf(kb: Kb): Library {
  const known = libraries.get(kb);
  if (known) return known;
  const articles = kb.articles.map((article): Indexed => ({
    article,
    units: unitsOf(article),
    title: new Set(stems(article.title)),
    headings: article.sections.map((s) => new Set(stems(s.heading))),
    questions: article.questions.map((q) => ({
      words: new Set(stems(q)),
      telling: tellingWords(q),
    })),
    about: new Set(stems([article.title, article.summary, ...article.tags].join(" "))),
  }));
  const weight = rarity(
    articles.map(({ units, about }) => new Set([...about, ...units.flatMap((u) => [...u.words])])),
  );
  const library: Library = { articles, weight };
  libraries.set(kb, library);
  return library;
}

/** Words that carry no topic. */
const EMPTY = new Set(
  stems(
    "a an the i you my me we it is are was be do does did can could should would will to of in on at for from with and or if my your this that there what which who how when where why much many some any get got have has need want go going put use good best way thing tank aquarium fish please tell about not no so just really im ive dont long often",
  ),
);

/** Share of `wanted` found in `has`, weighted by how telling each word is. */
function coverage(
  wanted: readonly string[],
  has: ReadonlySet<string>,
  weight: Library["weight"],
): number {
  let found = 0;
  let total = 0;
  for (const word of wanted) {
    const w = weight(word);
    total += w;
    if (has.has(word)) found += w;
  }
  return total > 0 ? found / total : 0;
}

/** Weighs words by how few of the texts use them. */
function rarity(texts: readonly ReadonlySet<string>[]): (word: string) => number {
  const seenIn = new Map<string, number>();
  for (const text of texts) for (const word of text) seenIn.set(word, (seenIn.get(word) ?? 0) + 1);
  // Words that no text uses still count, so that a question about something else scores low.
  return (word) => Math.log(1 + texts.length / (0.5 + (seenIn.get(word) ?? 0)));
}

const tellingWords = (question: string): string[] => {
  const all = [...new Set(stems(question))];
  const telling = all.filter((w) => !EMPTY.has(w));
  return telling.length ? telling : all;
};

/** Share of the words in either text that are in both. */
function overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / (a.size + b.size - shared || 1);
}

interface FindOptions {
  /** Look only in these articles. */
  articles?: readonly string[];
  /** Take the points from the section with this heading, whatever fits the words best. */
  section?: string;
  /** Results to return, one per article. */
  limit?: number;
  /** Sentences or list points per result. */
  points?: number;
}

export function findPassages(kb: Kb, question: string, options: FindOptions = {}): Passage[] {
  const { articles, section, limit = 3, points = 4 } = options;
  const library = libraryOf(kb);
  const { weight } = library;
  const wanted = tellingWords(question);
  if (!wanted.length) return [];
  const everyWord = new Set(stems(question));

  return library.articles
    .filter(({ article }) => !articles || articles.includes(article.id))
    .map((entry) => {
      // An article lists the questions it answers. Being close to one of those is the strongest sign.
      const asked = Math.max(
        0,
        ...entry.questions.map(
          (q) =>
            0.6 * coverage(wanted, q.words, weight) +
            0.4 * coverage(q.telling, new Set(wanted), weight),
        ),
      );
      // "How do I move an aquarium" and "why is my fish not moving" share their one telling word.
      const alike = Math.max(
        overlap(everyWord, entry.title),
        ...entry.questions.map((q) => overlap(everyWord, q.words)),
      );
      const body = new Set(entry.units.flatMap((u) => [...u.words]));
      const score =
        (asked > 0.99 && alike >= 0.4 ? 0.3 : 0) +
        0.6 * asked +
        0.2 * coverage(wanted, entry.about, weight) +
        0.2 * coverage(wanted, body, weight);
      return { entry, score, asked, rank: score + 0.15 * alike };
    })
    .sort((a, b) => b.rank - a.rank || a.entry.article.id.localeCompare(b.entry.article.id))
    .slice(0, limit)
    .map(({ entry, score, asked }) => ({
      ...bestPoints(entry, question, points, section),
      score,
      asked,
    }));
}

/** A sentence that tells the reader to do something. */
const DOING =
  /^(\d|(add|aim|change|check|choose|clean|cut|do|drain|feed|fill|fit|float|give|go|keep|leave|let|look|match|mix|move|net|place|pour|put|raise|remove|restart|rinse|run|set|siphon|start|stop|switch|take|test|treat|turn|unplug|use|wash|watch|work)\b)/i;

/** A heading over the reasons for something. */
const EXPLAINING = /^(what|why)\b/i;

/** What kind of sentence answers a question that starts this way. */
const ANSWERS: readonly (readonly [RegExp, RegExp])[] = [
  [/^how (much|many|long|often|deep|thick|big|fast)|^what (size|level|temperature)|^when\b/, /\d/],
  [/^how (do|can|should) i\b|\bwhat (do|can|should) i do\b/, DOING],
  [/^why\b/, /\b(because|since|causes?|so that|makes?|means?|cannot)\b/],
];

/** Share of a question that one sentence has to cover to stand as the answer. */
const DIRECT = 0.6;
/** Leaves out lead-ins ("Three things matter:") and items that finish one ("take out nitrate;", "40 mg/L with 25%"). */
const standsAlone = (text: string): boolean =>
  text.length > 24 &&
  !/[:;]$/.test(text) &&
  !/^[a-z]/.test(text) &&
  !/^\d[^.]*$/.test(text) &&
  !/^the (first|second|third|last) (point|one)\b/i.test(text);

/** The section that covers the question best: its most telling sentence first, then the rest in reading order. */
function bestPoints(
  { article, units, headings }: Indexed,
  question: string,
  count: number,
  wantedHeading?: string,
): Omit<Passage, "score" | "asked"> {
  const wanted = tellingWords(question);
  // Within an article, a word is telling when few of its sections use it.
  const weight = rarity(
    headings.map(
      (heading, section) =>
        new Set([
          ...heading,
          ...units.filter((u) => u.section === section).flatMap((u) => [...u.words]),
        ]),
    ),
  );
  const form = ANSWERS.find(([asks]) => asks.test(question.toLowerCase()))?.[1];
  const scored = units.map((unit) => ({ unit, score: coverage(wanted, unit.words, weight) }));
  // "How do I" wants the section that says what to do, not the one that explains why.
  const steps = /^how (do|can|should) i\b/i.test(question);
  const instructing = (section: number): number => {
    const own = units.filter((u) => u.section === section);
    return own.filter((u) => DOING.test(u.text)).length / Math.max(own.length, 4);
  };
  const sectionScore = headings.map((heading, section) => {
    const own = scored
      .filter((s) => s.unit.section === section)
      .map((s) => s.score)
      .sort((a, b) => b - a);
    return (
      (steps && EXPLAINING.test(article.sections[section].heading) ? 0.5 : 1.5) *
        coverage(wanted, heading, weight) +
      (own[0] ?? 0) +
      0.5 * (own[1] ?? 0) +
      0.3 * (own[2] ?? 0) +
      (steps ? 2 * instructing(section) : 0)
    );
  });
  const best = wantedHeading
    ? article.sections.findIndex((s) => s.heading === wantedHeading)
    : sectionScore.indexOf(Math.max(...sectionScore));
  const inSection = scored
    .map((s, position) => ({ ...s, position }))
    // A few words on their own, such as "There are exceptions.", say nothing once taken out.
    .filter((s) => s.unit.section === best && standsAlone(s.unit.text));
  // The first sentence sets the scene, so it wins against others that fit equally well.
  const ranked = inSection
    .map((s, i) => ({
      ...s,
      rank:
        s.score +
        (i === 0 ? 0.15 : 0) +
        (s.unit.bullet ? 0.05 : 0) +
        (s.score > 0 && form?.test(s.unit.text) ? 0.25 : 0),
      leans: LEANING.test(s.unit.text) ? 0.4 : 0,
    }))
    .sort((a, b) => b.rank - a.rank || a.position - b.position);
  const [first] = [...ranked].sort((a, b) => b.rank - b.leans - (a.rank - a.leans));
  const rest = ranked
    .filter((s) => s !== first)
    .slice(0, count - 1)
    .sort((a, b) => a.position - b.position);
  return {
    article,
    heading: article.sections[best].heading,
    direct:
      first !== undefined &&
      first.leans === 0 &&
      coverage(wanted, new Set(stems(sentencesOf(first.unit.text)[0])), weight) >= DIRECT,
    points: [first, ...rest].flatMap((s) => (s ? [tidy(s.unit.text)] : [])),
  };
}

interface Symptoms {
  problem: Problem;
  /** The name, each other name and each sign on its own. */
  phrases: ReadonlySet<string>[];
  all: ReadonlySet<string>;
}

const symptomLists = new WeakMap<Kb, { list: Symptoms[]; weight: Library["weight"] }>();

function symptomsOf(kb: Kb): { list: Symptoms[]; weight: Library["weight"] } {
  const known = symptomLists.get(kb);
  if (known) return known;
  const list = kb.problems.map((problem): Symptoms => {
    const texts = [problem.name, ...problem.aliases, ...problem.signs];
    return {
      problem,
      phrases: texts.map((text) => new Set(stems(text))),
      all: new Set(stems([...texts, problem.cause].join(" "))),
    };
  });
  const entry = { list, weight: rarity(list.map((s) => s.all)) };
  symptomLists.set(kb, entry);
  return entry;
}

/** A fish that lies on its side is in trouble. A sore on its side is only a place. */
export const ON_ITS_SIDE =
  /(?<!\b(?:sore|spot|mark|patch|wound|lump|hole|bump|ulcer|cut|scratch|stripe)(?:s|es)? )\bon (?:its|their|his|her|one) sides?\b/g;

/** "They are all at the top breathing" says the same without the word. */
export const GASPING =
  /\bgasp\w*|\bgulp\w* (?:for )?air\b|\b(?:going|goes|go|swims?|swimming|coming|comes) (?:up )?to the (?:top|surface)\b|\bat the (?:top|surface)\b.*\bbreath\w*|\bbreath\w*\b.*\bat the (?:top|surface)\b/g;

/** "My kid poured juice in the tank", but not "I poured the new water in". */
export const SPILLED =
  /\b(?:poured|spilled|spilt|tipped) (?!(?:\w+ ){0,2}water\b).*\bin(?:to)? .*\b(?:tank|aquarium|water)\b/g;

/** Words that people use for the same symptom as the library. */
const SYMPTOM_WORDS: readonly (readonly [RegExp, string])[] = [
  [/\bblack (fuzz\w*|hair\w*|beard|brush|tufts?)\b/g, "black beard brush tufts"],
  [
    /\beyes?\b.*\b(swollen|bulging|popping|sticking|big(?:ger)?|huge)( out)?\b/g,
    "bulging eye popeye",
  ],
  [
    /\b(fins?|tails?)\b.*\b(falling (apart|off)|shredded|splitting|(black|white|red|brown) (edges?|tips?|lines?))\b/g,
    "ragged shrinking fin edges, dark line along the fin edge",
  ],
  [
    /\b(fins?|tails?)\b.*\b(shorter|shrinking|shrunk|smaller|disappear\w*|missing|going|gone|wearing away|eaten away)\b/g,
    "fin rot, fins getting shorter, ragged shrinking fin edges",
  ],
  [
    /\b(is|are|just|been|seems?|looks?|acting|getting|very|so|bit|really) (\w+ )?(slow|sluggish|lazy|lethargic|sleepy|tired|weak|lifeless|listless)\b/g,
    "lethargy listless weak lying on the bottom",
  ],
  [
    /\b(swim\w*|zoom\w*|rac(e|es|ing)|dart\w*|dash\w*)\b.*\b(crazy|mad|nuts|frantic\w*|manic|wild(ly)?)\b/g,
    "fish going crazy, erratic swimming, darting",
  ],
  [/\b(dots?|specks?|salt grains?)\b/g, "spots dots"],
  [/\bgulp\w*\b/g, "gasping surface breathing"],
  [/\b(scratch\w*|rubb\w*|itch\w*)\b/g, "rubbing flashing"],
  [/\b(bloat\w*|swollen|fat belly)\b/g, "swollen belly"],
  [/\b(fuzz\w*|fluff\w*|cotton\w*)\b/g, "cotton fluffy fungus"],
  [/\b(milky|cloudy|murky|hazy|foggy)\b/g, "cloudy milky water"],
  [/\b(sideways|upside down)\b/g, "swims upside down side"],
  [ON_ITS_SIDE, "swims upside down side"],
  [GASPING, "gasping surface breathing"],
  [SPILLED, "household chemical cleaning products"],
  [
    /\b(filter|pump)\b.*\b(stopped|quit|died|dead|not (working|running)|(wont|isnt) \w+)\b/g,
    "filter not running, no flow",
  ],
  [
    /\b(tiny|small|little|white) (white )?(bugs?|insects?|mites?)\b(?!.*\b(plants?|lea(f|ves)|surface)\b)/g,
    "white specks darting, copepods",
  ],
  [/\b(bought|new|got)\b.*\b(died|dead|dying)\b/g, "new fish die after purchase"],
  [
    /\bwhite (stuff|crust|line|marks?|residue)\b.*\b(glass|lid|rim|waterline)\b/g,
    "white crust limescale at the waterline",
  ],
  [
    /\byellow\w*\b.*\b(bottom|lower|old(er|est)?|base)\b|\b(bottom|lower|old(er|est)?) lea(f|ves)\b.*\byellow\w*/g,
    "oldest leaves turn yellow, nitrogen deficiency",
  ],
  [
    /\b(new|top|young(est)?|newest) (lea(f|ves)|growth)\b.*\b(yellow\w*|pale|white)\b/g,
    "newest leaves pale yellow, iron deficiency",
  ],
  [/\b(plants|moss)\b.*\bbrown\b|\bbrown leaves\b/g, "old leaves turn yellow then brown"],
  [/\bat the top\b/g, "at the surface"],
  [/\bwater on the floor\b|\bfloor is wet\b/g, "aquarium leak, water on the stand or floor"],
  [/\beat\w* (my |the |all )+plants\b/g, "eating plants chewed leaves"],
  [/\b(hit|bang|bump|crash)\w* (into |against )?(the )?(glass|walls?)\b/g, "glass surfing"],
  [/\bheater\b.*\bcold\b/g, "heater not heating"],
  [
    /\b(lost|los(es|ing)|fad(ed|es|ing)) (its |their |his |her |all )*colou?rs?\b/g,
    "loss of colour paler fading",
  ],
  [/\bbull(y|ies|ied|ying)\b|\bchas(e|es|ed|ing) each other\b/g, "bully chases"],
  [/\b(red|open|bleeding|bloody) (sores?|ulcers?|wounds?)\b/g, "open sores red streaks"],
  [/\bheaters?\b.*\b(crack|explod|burst|shatter|smash)\w*/g, "cracked heater electric shock"],
  [
    /\b(tank|aquarium|glass)\b.*\b(crack\w*|leaks?|leaking)\b|\bleak(s|ing|y)? (\w+ )?(tank|aquarium)\b/g,
    "aquarium leak, cracked tank",
  ],
  [
    /\bstring(s|y)?\b.*\b(bum|butt|bottom|behind|vent|anus|poo\w*|faeces|feces)\b|\b(white|clear|long) (\w+ )?(poo\w*|faeces|feces)\b/g,
    "white stringy droppings, stringy poop",
  ],
  [
    /\b(ripped|shredded|torn) (fins?|tails?)\b|\b(fins?|tails?)\b.*\b(ripped|shredded|torn)\b/g,
    "torn fins",
  ],
  [/\b(loud|buzz\w*|humm\w*|rattl\w*|gurgl\w*)\b/g, "noisy rattling humming"],
  [/\bscales? .*\b(stick\w*|stand\w*|up|out)\b/g, "raised scales pinecone"],
  [/\beggs?\b(?=.*\bsmell)|\bsmell\w*\b(?=.*\beggs?\b)/g, "rotten egg smell"],
  [/\b(smells?|stinks?) (bad|awful|terrible|foul|rotten|off)\b|\bstinks?\b/g, "rotten smell"],
  [/\b(stopped|not|wont|doesnt|isnt|refus\w*) (eat|feed)\w*/g, "not eating refuses food"],
  [/\b(died|dead|dies|dying)\b/g, "dying deaths dead"],
  [/\bmelt\w*\b/g, "melt melting"],
  [
    /\b(tiny|small|little|baby|lots of|too many) snails\b|\brid of\b.*\bsnails\b|\bsnails? (everywhere|all over|explosion)\b/g,
    "pest snail outbreak",
  ],
  [
    /\b(gold)?fish\b.*\b(turn(ed|ing|s)?|going|gone|went|getting) (white|pale)\b/g,
    "fish turning white, loss of colour, paler, fading",
  ],
  [
    /\b(los\w*|lack\w*|no|gone|faded|fading|washed out|dull) (all )?(of )?(its|his|her|their|the|in)? ?colou?rs?\b|\bcolou?rs? (is |are |has |have )?(gone|going|fad\w*|dull|washed out|disappear\w*)\b/g,
    "loss of colour, paler, fading",
  ],
  [
    /\bbrown (stuff|gunk|slime|dust|film|coating|layer|spots?|algae)\b.*\b(plants?|leaves|glass|sand|gravel|rocks?|wood|everything|everywhere)\b/g,
    "brown algae, diatoms, brown dust",
  ],
  [
    /\b(turn\w*|gone|going|went|getting|got|looks?) (very |really |all |so )?(dark(er)?|black)\b/g,
    "darker colour",
  ],
  [
    /\bbreath\w* (\w+ )?(heav\w*|hard|fast|rapid\w*|quick\w*)\b|\b(heavy|fast|rapid|hard|quick) breathing\b/g,
    "gasping, fast breathing",
  ],
  [/\bturn(ed|ing|s)? white\b/g, "white milky"],
  [
    /\b(sit|sits|sitting|lies|lay|lays|lying|laying|resting|staying|stays|hanging) (\w+ )?(on|at|near) the (bottom|floor|gravel|sand)\b/g,
    "lying on the bottom, bottom sitting, lethargy",
  ],
];

export interface ProblemMatch {
  problem: Problem;
  /** 0 to about 1. */
  score: number;
}

/** Problems whose name or signs match a description, best first. */
export function findProblems(kb: Kb, text: string, limit = 5): ProblemMatch[] {
  const { list, weight } = symptomsOf(kb);
  const described = SYMPTOM_WORDS.reduce((t, [pattern, same]) => t.replace(pattern, same), text);
  const wanted = tellingWords(described);
  if (!wanted.length) return [];
  return list
    .map(({ problem, phrases, all }) => {
      const closest = Math.max(
        ...phrases.map((phrase) => {
          const own = [...phrase].filter((w) => !EMPTY.has(w));
          return (
            0.6 * coverage(wanted, phrase, weight) + 0.4 * coverage(own, new Set(wanted), weight)
          );
        }),
      );
      return { problem, score: 0.65 * closest + 0.35 * coverage(wanted, all, weight) };
    })
    .sort((a, b) => b.score - a.score || a.problem.id.localeCompare(b.problem.id))
    .slice(0, limit);
}
