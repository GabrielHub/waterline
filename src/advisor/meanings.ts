import type { advisorCopy } from "../copy/advisor";
import type { Intent } from "./types";

/** Each group has a file of examples of its own in research/questions. */
export type Group =
  | "room"
  | "food"
  | "life"
  | "signs"
  | "water"
  | "start"
  | "plants"
  | "gear"
  | "home";

/** What answers a question. Without any of these, the question on the button is asked as it stands. */
export interface Stands {
  /** Another wording of it that the rules hear well. */
  as?: string;
  /** The same when no animal is meant. */
  asAll?: string;
  /** A first sentence in the copy file, with a passage of the library below it. */
  basic?: keyof typeof advisorCopy.basics;
  /** The id of a problem in the library. */
  problem?: string;
  /** The calculation that answers it, where the rules would choose another. */
  intent?: Intent;
  /** A sentence that needs no library. */
  reply?: "thanks" | "offTopic" | "app" | "mine" | "cannotSee";
}

export type State =
  | "planning"
  | "cycling"
  /** Animals live in it, so it is no plan and no empty filter that is starting up. */
  | "stocked"
  /** The same, and somebody said so. While a tank starts up, its plan also lists animals still to come. */
  | "moved-in"
  | "empty"
  /** One kind of animal lives here. */
  | "alone"
  /** Nobody said which animal or plant `ask` is about. */
  | "none"
  /** Shrimp or snails live here. */
  | "shelled"
  | "goldfish"
  /** Cichlids from Lake Malawi live here. */
  | "malawi"
  /** The tank is too small for the animal that is meant, or for one that lives here. */
  | "cramped"
  /** There is hardly room for one more. */
  | "full"
  /** The last test shows ammonia or nitrite. */
  | "toxic"
  /** The last test shows more nitrate than the animals here should have. */
  | "old-water"
  /** Nothing was asked before. */
  | "fresh";

/** Another answer to the same question, for other words in it, another kind of animal or another state of the tank. */
export interface Variant extends Stands {
  /** Tested on the question and on the kind of the animal that is meant. */
  words?: RegExp;
  when?: State | readonly State[];
  /** The question on the button, where these words change it. */
  ask?: string;
}

/**
 * Something people want to know. `{animal}`, `{other}`, `{plant}`, `{material}`, `{problem}`, `{term}` and `{value}` stand
 * for what the question is about, and `{mine}` for "my bettas" when they live in this tank. A meaning with one of them in
 * `ask`, without `askAll`, has no answer until somebody says which one is meant.
 */
export interface Meaning extends Stands {
  id: string;
  group: Group;
  /** What the person wants to know, and where the neighbours begin. For whoever writes the examples. */
  gloss: string;
  /** The question on the "did you mean" button. */
  ask: string;
  /** The same when no single animal is meant. */
  askAll?: string;
  /** The meaning that takes over when nothing that `ask` needs was named. */
  without?: string;
  /** The first that applies is used. */
  variants?: readonly Variant[];
}

/** Fish that gasp need air at once, whatever else the question asks. */
const GASPING: Variant = { words: /\bgasp\w*/, as: "my fish are gasping at the surface" };
/** Nitrite in a filter that is starting up without animals shows that it works. */
const NITRITE_CYCLING: Variant = {
  words: /\bnitrites?\b/,
  when: ["cycling", "empty"],
  basic: "nitriteCycling",
};
/** Growing tips that come out small and twisted. */
const TWISTED: Variant = {
  words: /\b(twist\w*|curl\w*|stunt\w*|crinkl\w*|deform\w*|crumpl\w*|tiny (tips?|leaves|new))\b/,
  ask: "Why are the new leaves small and twisted?",
  problem: "stunted-tips",
};
/** After a death, before anyone knows the cause. */
const REPLACING =
  /\b(replace|replacement|(get|buy|add|have|order|put) (another|one|some|more|new)|new ones?|new (fish|shrimps?|snails?))\b/;

/** Copper that is in the water already, or on its way there. It kills shrimp and snails. */
const COPPER: readonly Variant[] = [
  {
    words:
      /^(?!(can|could|may|should|is|are|will|would|do|does|how|which|what)\b).*(\bcopper\b.*\b(already|poured|put|added|dosed|used|gave|in the (water|tank))\b|\b(poured|put|added|dosed|used|gave)\b.*\bcopper\b)/,
    when: "shelled",
    problem: "copper-poisoning",
  },
  { words: /\bcopper\b/, as: "can i use copper medicine" },
];

export const MEANINGS: readonly Meaning[] = [
  /* ---- room: size of the tank, numbers, company and ideas */
  {
    id: "tank-big-enough",
    group: "room",
    gloss:
      "Is this tank big enough for the animals in it, or for one that is meant for it. About numbers it is overstocked. The size a kind needs in general is tank-size-for.",
    ask: "Is my tank big enough for {animal}?",
    as: "is my tank big enough for {mine}",
    askAll: "Is my tank big enough for my animals?",
    variants: [{ when: ["empty", "none"], basic: "tankSize" }],
  },
  {
    id: "tank-size-for",
    group: "room",
    gloss:
      "The smallest tank a named kind needs, also whether it can live in a bowl, vase or jar. Whether this tank will do is tank-big-enough.",
    ask: "What size tank do {animal} need?",
    askAll: "What size tank do my animals need?",
    asAll: "is my tank big enough for my animals",
    without: "tank-to-buy",
    variants: [
      { words: /\b(bowls?|vases?|jars?|cups?)\b/, as: "can {animal} live in a bowl", asAll: "" },
      { when: ["empty", "none"], basic: "tankSize" },
    ],
  },
  {
    id: "tank-to-buy",
    group: "room",
    gloss: "Which size or shape of tank a beginner should buy, with no animal named.",
    ask: "What size tank should I buy?",
    basic: "tankSize",
  },
  {
    id: "tiny-tank",
    group: "room",
    gloss: "What can live in a very small tank, a bowl or a jar, with no animal named.",
    ask: "What can live in a very small tank?",
    basic: "smallTank",
  },
  {
    id: "overstocked",
    group: "room",
    gloss:
      "Are there too many animals in here now: too many, too full, crowded. Whether more would fit is room-for-more. Where the surplus can go is rehome.",
    ask: "Is my tank overstocked?",
    variants: [{ when: "empty", as: "How many more fish can I add?" }],
  },
  {
    id: "room-for-more",
    group: "room",
    gloss:
      "How many fish fit, or is there room for more, with no kind named. For one kind it is how-many-of. Which kinds is what-next.",
    ask: "How many more fish can I add?",
  },
  {
    id: "how-many-of",
    group: "room",
    gloss:
      "The most of one kind that fits: how many of them can I have in here. The least they need for company is company.",
    ask: "How many {animal} can I keep in my tank?",
    without: "room-for-more",
  },
  {
    id: "company",
    group: "room",
    gloss:
      "Is the animal lonely, should I get him a friend, how many should live together at least. Which other kinds suit it is mates. The most that fit is how-many-of.",
    ask: "Do {animal} need company?",
    as: "do {animal} get lonely",
    askAll: "Do fish get lonely?",
    intent: "together",
    variants: [
      {
        words: /^(?=.*\bbettas?\b).*\b(girls?|boys?|females?|males?|wife|girlfriend)\b/,
        basic: "bettaPair",
      },
      { words: /\bgoldfish\b/, when: "cramped", basic: "goldfishCramped" },
      {
        words: /^(?!.*\bbettas?\b).*\b(friends?|another|more|budd(y|ies)|mates?)\b/,
        when: "cramped",
        basic: "crampedFriend",
      },

      {
        words: /^(?!.*\b(betta|goldfish)\b).*\b((only|just)\b.*\b(\d+|one|two|three|four)|left)\b/,
        ask: "What if only a few of a group are left?",
        basic: "groupTopUp",
      },
      { words: /\bgoldfish\b/, basic: "goldfishCompany" },
      { words: /\bbettas?\b/, basic: "bettaMate" },
      { when: "none", basic: "company" },
    ],
  },
  {
    id: "add-these",
    group: "room",
    gloss:
      "May I add a named kind, with or without a number, also one more of the kind that lives here. Without a name it is what-next or fish-now.",
    ask: "Can I add {animal}?",
    without: "room-for-more",
    variants: [
      {
        words: /\b(dyed|painted|tattoo\w*|injected)\b/,
        ask: "Can I add dyed fish?",
        basic: "dyed",
      },
    ],
  },
  {
    id: "live-together",
    group: "room",
    gloss:
      "Can two kinds live together, will one eat, chase or hurt the other. One of them may be the one that lives here.",
    ask: "Can {animal} live with {other}?",
    without: "get-along",
  },
  {
    id: "get-along",
    group: "room",
    gloss:
      "Do the animals I have suit each other, with no kind named. A fight that is going on is fighting.",
    ask: "Do my animals get along?",
    intent: "together",
    variants: [
      {
        words: /\bshrimps?\b.*\bfish\b|\bfish\b.*\bshrimps?\b/,
        ask: "Can shrimp live with fish?",
        basic: "shrimpWithFish",
      },
      { when: "empty", basic: "mixing" },
      { when: "alone", as: "can {animal} live together" },
    ],
  },
  {
    id: "mates",
    group: "room",
    gloss:
      "Which other animals can live with this one: tank mates. Ideas with no animal in mind are what-next.",
    ask: "What can live with {animal}?",
    without: "what-next",
  },
  {
    id: "what-next",
    group: "room",
    gloss:
      "Which animals would suit this tank, what to add next, any ideas, also with a wish: colourful, small, calm, active, cheap, for the bottom or top, a shoal, a centrepiece, shrimp, snails, without a heater, easy to breed. Easy or first fish is easy-fish.",
    ask: "What can I add to my tank?",
    as: "what should i add next",
    variants: [
      {
        words: /\b(what|which|best) (kind of |type of )?snails?\b/,
        ask: "Which snail should I get?",
        basic: "snailPick",
      },
    ],
  },
  {
    id: "easy-fish",
    group: "room",
    gloss: "The easiest, hardiest or first fish, for a beginner or a child.",
    ask: "What is the easiest fish to keep?",
  },
  {
    id: "clean-up-crew",
    group: "room",
    gloss:
      "Animals that eat algae or keep the tank clean. Getting rid of algae in other ways is algae. Animals that eat snails are snail-plague.",
    ask: "Which animals eat algae?",
    as: "what can i add to eat algae",
    variants: [
      {
        words:
          /^(?=.*\b(plec\w*|plecos?)\b).*\b(poo\w*|waste|mess|dirt|droppings?|clean\w*|muck)\b/,
        when: "goldfish",
        ask: "Can a pleco clean up after goldfish?",
        basic: "plecoGoldfish",
      },
      {
        words: /\b(poo\w*|waste|droppings?|crap|shit|muck)\b/,
        ask: "Which animal eats fish waste?",
        basic: "noPooEater",
      },

      {
        words: /\bplecos?\b|\bneed\b.*\bcrew\b/,
        ask: "Do plecos clean the tank?",
        basic: "cleaners",
      },
      { words: /\bcorydoras\b/, ask: "Do corydoras clean the tank?", basic: "coryAlgae" },
    ],
  },
  {
    id: "mix-kinds",
    group: "room",
    gloss: "Can different kinds of fish share a tank, in general and with no kind named.",
    ask: "Can I mix different kinds of fish?",
    basic: "mixing",
  },
  {
    id: "one-of-each",
    group: "room",
    gloss: "Is it fine to keep one or two of many kinds rather than proper groups.",
    ask: "Can I keep one of each kind?",
    basic: "oneOfEach",
  },
  {
    id: "swap",
    group: "room",
    gloss: "Take one named kind out and put another in, or get one instead of the other.",
    ask: "Can I replace {animal} with {other}?",
    without: "what-next",
  },
  {
    id: "who-goes",
    group: "room",
    gloss: "Which of my fish should leave. Where they can go is rehome.",
    ask: "Which fish should I rehome?",
    as: "which fish should i get rid of first",
  },
  {
    id: "take-out",
    group: "room",
    gloss: "What changes in this tank if a named kind leaves.",
    ask: "What happens if I remove {animal}?",
    without: "who-goes",
  },
  {
    id: "rehome",
    group: "room",
    gloss:
      "Fish have to leave because there are too many or nobody wants them: a shop, a club, selling. Letting them go in a river or pond is release.",
    ask: "Where can I give my fish away?",
    basic: "tooMany",
  },
  {
    id: "outgrown",
    group: "room",
    gloss:
      "A fish has grown or will grow too big for the tank, also whether fish stay small in a small tank.",
    ask: "What if a fish gets too big?",
    basic: "outgrown",
    variants: [
      {
        words:
          /^(?!.*\b(stay|stays|remain|stop|stops|will|stunt\w*) (small|smaller|growing)\b).*\b(stay|keep|leave|live|here|still|okay|ok|bigger tank|grown|grew|bigger)\b/,
        when: ["cramped", "stocked"],
        ask: "Is my tank still big enough?",
        as: "is my tank big enough for {mine}",
        asAll: "is my tank big enough for my animals",
      },

      {
        words:
          /\b(stay|stays|remain|stop|stops|stunt\w*|size of (the|their|its) tank|fit the tank)\b/,
        ask: "Do fish stay small in small tanks?",
        basic: "adultSize",
      },
    ],
  },
  {
    id: "filter-for-more",
    group: "room",
    gloss: "Can a bigger filter or more water changes make room for more fish.",
    ask: "Can a bigger filter allow more fish?",
    basic: "changesNoRoom",
  },
  {
    id: "messiest",
    group: "room",
    gloss: "Which of my animals makes the most waste.",
    ask: "Which of my fish makes the most mess?",
    as: "which fish makes the most mess",
    variants: [{ when: "empty", basic: "poop" }],
  },

  {
    id: "upgrade",
    group: "room",
    gloss:
      "Would another or bigger tank, mostly with its size, do for the animals that live here. The size they need is tank-size-for.",
    ask: "Would a bigger tank be enough for all my animals?",
    as: "is my tank big enough for {mine}",
    asAll: "is my tank big enough for my animals",
    variants: [{ when: "empty", basic: "tankSize" }],
  },
  {
    id: "more-same",
    group: "room",
    gloss:
      "Would more of the same kind stop the fighting, nipping or shyness. How many a kind needs is company.",
    ask: "Would more of the same kind calm them?",
    basic: "moreSpreads",
    variants: [
      { words: /\bbettas?\b/, basic: "bettaPair" },
      { when: "toxic", as: "can i add fish now" },
      { when: "full", basic: "moreNoRoom" },
      { when: "cramped", basic: "crampedFriend" },
    ],
  },
  /* ---- food */
  {
    id: "feed-how-much",
    group: "food",
    gloss:
      "The size of a meal: how much, how many pellets or flakes. How many meals is feed-how-often. Doubt about giving too much is overfeeding.",
    ask: "How much should I feed {animal}?",
    askAll: "How much should I feed my fish?",
  },
  {
    id: "feed-how-often",
    group: "food",
    gloss: "How many times a day or week to feed, and at what time of day.",
    ask: "How often should I feed {animal}?",
    askAll: "How often should I feed my fish?",
    variants: [
      {
        words: /\b(time of day|morning|evening|night|lights? (is |are )?o(n|ff)|when)\b/,
        ask: "What time of day should I feed?",
        basic: "feedTime",
      },
    ],
  },
  {
    id: "feed-what",
    group: "food",
    gloss:
      "Which food an animal eats or needs. Food for people is people-food, and frozen against dry is frozen-or-dry.",
    ask: "What do {animal} eat?",
    as: "what do i feed {animal}",
    askAll: "What should I feed my fish?",
    variants: [{ when: ["empty", "none"], basic: "frozenDry" }],
  },
  {
    id: "feed-today",
    group: "food",
    gloss: "Should I feed today or stop for now, because of a test, an illness or a new tank.",
    ask: "Should I feed my fish today?",
    as: "can i feed the fish today",
  },
  {
    id: "overfeeding",
    group: "food",
    gloss: "Am I giving too much, food is left over or lies on the bottom.",
    ask: "Am I feeding too much?",
    basic: "overfeeding",
  },
  {
    id: "food-spilled",
    group: "food",
    gloss: "A lot of food went in by accident, by a child or straight from the tin.",
    ask: "Too much food fell in. What now?",
    basic: "spilledFood",
  },
  {
    id: "begging",
    group: "food",
    gloss: "The animal always seems hungry, begs or comes to the glass for food.",
    ask: "Why does my fish always seem hungry?",
    basic: "begging",
  },
  {
    id: "days-without-food",
    group: "food",
    gloss:
      "How long fish can go without food, or is it bad to skip a day. Being away from home is holiday.",
    ask: "How long can fish go without food?",
    basic: "fasting",
    variants: [
      {
        words: /\b(skip\w*|one day|a day|today|fast(ing)? day)\b/,
        ask: "Can I skip a day of feeding?",
        basic: "skipFeeding",
      },
    ],
  },
  {
    id: "people-food",
    group: "food",
    gloss: "Food from the kitchen: bread, rice, meat, egg, peas, cucumber and other vegetables.",
    ask: "Can fish eat human food?",
    basic: "humanFood",
    variants: [
      {
        words: /\b(blood ?worms?|beef ?hearts?|meat|mince|tubifex|brine|frozen|protein)\b/,
        when: "malawi",
        ask: "Can mbuna eat rich food?",
        basic: "mbunaFood",
      },
      { words: /\bbeef ?hearts?\b/, ask: "Can I feed beef heart?", basic: "beefHeart" },

      {
        words:
          /\b(peas?|cucumbers?|courgettes?|zucchini|lettuce|spinach|carrots?|broccoli|vegetables?|veg|veggies|greens|kale|cabbage|potato(es)?|pumpkin)\b/,
        ask: "Can I feed vegetables?",
        basic: "vegetables",
      },
    ],
  },
  {
    id: "frozen-or-dry",
    group: "food",
    gloss: "Frozen, live or dry food: which is better and how often.",
    ask: "Is frozen food better than dry food?",
    basic: "frozenDry",
    variants: [
      {
        words: /\b(blood ?worms?|beef ?hearts?|meat|mince|tubifex|brine|frozen|protein)\b/,
        when: "malawi",
        ask: "Can mbuna eat rich food?",
        basic: "mbunaFood",
      },
      { words: /\bbeef ?hearts?\b/, ask: "Can I feed beef heart?", basic: "beefHeart" },
    ],
  },
  {
    id: "food-age",
    group: "food",
    gloss: "How long an open tin of food keeps, and whether old food is fine.",
    ask: "How long does fish food keep?",
    basic: "foodAge",
  },
  {
    id: "feed-grazers",
    group: "food",
    gloss: "Do shrimp and snails need food of their own, or do they live on algae and scraps.",
    ask: "Do shrimp and snails need feeding?",
    basic: "feedGrazers",
    variants: [
      { words: /\b(leaf|leaves)\b/, ask: "Do shrimp eat dried leaves?", basic: "shrimpLeaves" },
    ],
  },

  /* ---- life: care, size, age, breeding and normal behaviour */
  {
    id: "about",
    group: "life",
    gloss:
      "Tell me about this animal, how do I look after it, is it easy or hard to keep. Easy kinds in general are easy-fish.",
    ask: "How do I care for {animal}?",
    as: "tell me about {animal}",
    askAll: "How do I look after my tank?",
    variants: [
      {
        words: /\b(hard|hardy|easy|easier|difficult|beginners?|start with|first fish)\b/,
        ask: "Are {animal} hard to keep?",
      },
      { when: "none", basic: "routine" },
    ],
  },
  {
    id: "lifespan",
    group: "life",
    gloss: "How long they live, how old they get. Whether a sick one will live is recover.",
    ask: "How long do {animal} live?",
    askAll: "How long do fish live?",
  },
  {
    id: "adult-size",
    group: "life",
    gloss: "How big the animal gets and how fast it grows. Too big for the tank is outgrown.",
    ask: "How big do {animal} get?",
  },
  {
    id: "habitat",
    group: "life",
    gloss:
      "What the animal wants in its tank: caves, plants, places to hide or rest, sand, a gentle flow. Water values are right-water.",
    ask: "What do {animal} like in their tank?",
    as: "what should the tank of {animal} have in it",
    intent: "care",
  },
  {
    id: "identify",
    group: "life",
    gloss: "Which fish, snail or plant is this one, that I describe or have without a name.",
    ask: "What kind of fish is this?",
    reply: "cannotSee",
  },
  {
    id: "origin",
    group: "life",
    gloss: "Where the animal comes from in the wild.",
    ask: "Where do {animal} come from?",
  },
  {
    id: "male-or-female",
    group: "life",
    gloss: "How to tell male from female, is it a boy or a girl.",
    ask: "How do I tell male and female {animal} apart?",
  },
  {
    id: "breed",
    group: "life",
    gloss:
      "How to get a kind to breed. Once there are eggs it is eggs, and once there are young it is babies.",
    ask: "How do I breed {animal}?",
    askAll: "How do fish breed?",
    variants: [
      {
        words: /\bcor(y|ys|ies|ydoras)\b/,
        ask: "How do I get corydoras to spawn?",
        basic: "coryBreeding",
      },
      { when: "none", basic: "eggLayers" },
    ],
  },
  {
    id: "stop-breeding",
    group: "life",
    gloss: "They breed too much and the person wants no more young.",
    ask: "How do I stop my fish breeding?",
    basic: "stopBreeding",
  },
  {
    id: "pregnant",
    group: "life",
    gloss: "Is she pregnant, does the round belly mean babies. When they come is birth.",
    ask: "Is my fish pregnant?",
    basic: "pregnant",
    variants: [
      { words: /\bshrimps?\b/, basic: "shrimpEggs" },
      {
        words:
          /^(?!.*\b(livebearer|guppy|guppies|platy|platies|molly|mollies|swordtails?)\b).*\bfish (goldfish-koi|betta|corydoras|tetra|barb|danio-minnow|rasbora|gourami|angelfish-discus|rainbowfish|loach|pleco|[a-z]+-cichlid)\b/,
        ask: "Do {animal} get pregnant?",
        basic: "eggLayers",
      },
    ],
  },
  {
    id: "birth",
    group: "life",
    gloss: "When she will give birth, and how many young come at once.",
    ask: "When will my fish give birth?",
    basic: "birth",
    variants: [
      {
        words: /\bhow many\b/,
        ask: "How many babies do fish have?",
        basic: "broods",
      },
    ],
  },
  {
    id: "eggs",
    group: "life",
    gloss:
      "There are eggs in the tank, on a shrimp, from a snail or in a fish's mouth: what are they, what to do, when do they hatch.",
    ask: "I found eggs. What now?",
    basic: "eggs",
    variants: [
      {
        words: /\bpink\b|\babove the (water|surface)\b|\bout of the water\b|\bunder the lid\b/,
        ask: "What is the pink clump above the water?",
        basic: "pinkEggs",
      },

      {
        words: /\bsnails?\b/,
        ask: "Will snail eggs hatch in my tank?",
        basic: "snailEggs",
      },
      {
        words: /\bshrimps?\b/,
        ask: "My shrimp carries eggs. What now?",
        basic: "shrimpEggs",
      },
      {
        words: /\bmouth\b/,
        ask: "Why does my cichlid hold eggs in its mouth?",
        basic: "mouthbrooder",
      },
      {
        words: /\b(hatch\w*|how long)\b/,
        ask: "When will the eggs hatch?",
        basic: "smallEggs",
      },
    ],
  },
  {
    id: "babies",
    group: "life",
    gloss:
      "There are baby fish or baby shrimp: will they be eaten, how can they be kept safe. Their food is fry-food.",
    ask: "I found baby fish. What now?",
    basic: "newborn",
    variants: [
      {
        words:
          /^(?=.*\bshrimps?\b).*\b(never|no|dont|cant|where|any)\b.*\b(see|seen|find|bab(y|ies)|young|shrimplets?)\b/,
        when: "alone",
        ask: "Why do I never see baby shrimp?",
        basic: "shrimpNoYoung",
      },
      {
        words: /^(will|would|do|does|can|could|are|is)\b.*\beat(s|en|ing)?\b/,
        ask: "Will other fish eat the young?",
        basic: "youngEaten",
      },

      { words: /\bshrimps?\b/, ask: "Will my baby shrimp survive?", basic: "shrimpBabies" },
    ],
  },
  {
    id: "fry-food",
    group: "life",
    gloss: "What and how often to feed baby fish.",
    ask: "What do I feed baby fish?",
    basic: "raisingFry",
    variants: [{ words: /\bshrimps?\b/, ask: "What do baby shrimp eat?", basic: "shrimpFryFood" }],
  },
  {
    id: "sleep",
    group: "life",
    gloss:
      "Do fish sleep, when and how, are they awake at night. Whether a still one is alive is asleep-or-dead.",
    ask: "Do fish sleep?",
    basic: "sleep",
    variants: [{ when: "toxic", as: "my fish is lying on the bottom" }],
  },
  {
    id: "asleep-or-dead",
    group: "life",
    gloss:
      "The animal does not move: is it alive, asleep or dead. For shrimp also: is this a dead one or an empty shell.",
    ask: "Is my fish asleep or dead?",
    basic: "asleep",
    variants: [
      {
        words: /^(?=.*\bshrimps?\b).*\b(shell|skin|empty|hollow)\b/,
        ask: "Is this a dead shrimp or a shell?",
        basic: "emptyShell",
      },
      { words: /\bsnails?\b/, ask: "Is my snail dead?", problem: "inactive-or-dying-snail" },
      { words: /\bshrimps?\b/, ask: "Is my shrimp dead?", basic: "deadShrimp" },
    ],
  },
  {
    id: "aggressive",
    group: "life",
    gloss: "Is this kind aggressive or peaceful by nature. A fight in the tank now is fighting.",
    ask: "Are {animal} aggressive?",
  },
  {
    id: "happy",
    group: "life",
    gloss:
      "Is the animal happy, stressed or bored, does it need toys, how can one tell. A clear sign of illness has its own meaning.",
    ask: "How do I know my fish is happy?",
    basic: "stressed",
    variants: [
      {
        words:
          /^(?!.*\b(how (do|can|would|will|to)|tell|know|signs?|bored|boring|boredom|toys?|play\w*|entertain\w*)\b)/,
        when: "stocked",
        ask: "Are my animals happy in there?",
        as: "do my animals feel at home",
        intent: "status",
      },

      {
        words: /^(?=.*\bbettas?\b).*\b(bored|boring|boredom|toys?|play\w*|entertain\w*)\b/,
        ask: "Do bettas get bored?",
        basic: "boredBetta",
      },
      {
        words: /\b(bored|boring|boredom|toys?|play\w*|entertain\w*)\b/,
        ask: "Do fish get bored?",
        basic: "boredFish",
      },
    ],
  },
  {
    id: "more-colour",
    group: "life",
    gloss: "How to bring out better colours. Colour that is fading is lost-colour.",
    ask: "How do I get brighter colours?",
    basic: "moreColour",
  },
  {
    id: "flaring",
    group: "life",
    gloss: "A betta spreads its gills or fights its reflection.",
    ask: "Why does my betta flare?",
    basic: "flaring",
  },
  {
    id: "bubble-nest",
    group: "life",
    gloss: "A nest of bubbles that a betta or gourami made. Other bubbles are tiny-bubbles.",
    ask: "Why is there a bubble nest?",
    basic: "bubbleNest",
  },
  {
    id: "digging",
    group: "life",
    gloss: "Fish dig in the sand, move the gravel or uproot things.",
    ask: "Why does my fish dig?",
    basic: "digging",
  },
  {
    id: "new-fish-hides",
    group: "life",
    gloss:
      "A fish bought a few days ago hides or does not eat yet. An old one that hides is hiding.",
    ask: "Why does my new fish hide?",
    basic: "newFishHide",
    variants: [{ when: "toxic", as: "my fish is hiding all the time" }],
  },
  {
    id: "noise-scares",
    group: "life",
    gloss: "Do noise, music, tapping on the glass or people walking past upset fish.",
    ask: "Does noise scare fish?",
    basic: "noise",
  },

  {
    id: "mate",
    group: "life",
    gloss:
      "A partner of the other sex, a pair, or a group of females of the kind that lives here. How many females for each male is sex-ratio, and two males is two-males.",
    ask: "Should {animal} live as a pair?",
    askAll: "Should I keep a male and a female together?",
    basic: "pairs",
    variants: [
      {
        words: /\bsororit\w*|^(?=.*\bbettas?\b).*\b(females|girls|ladies)\b/,
        ask: "Can female bettas live together?",
        basic: "sorority",
      },
      { words: /\bbettas?\b/, basic: "bettaPair" },
      { when: "toxic", as: "can i add fish now", asAll: "can i add fish now" },
      { words: /\bgoldfish\b/, when: "cramped", basic: "goldfishCramped" },
      { when: "cramped", basic: "crampedFriend" },
    ],
  },
  {
    id: "two-males",
    group: "life",
    gloss: "Do two or more males of one kind fight. Two different kinds are live-together.",
    ask: "Do two male {animal} fight?",
    askAll: "Do two males fight?",
    basic: "maleFish",
    variants: [
      { words: /\bbettas?\b/, basic: "maleBettas" },
      { words: /\b\w*(cichlids?|gouramis?)\b|\b(cichlid|gourami)/, basic: "maleCichlids" },
      { words: /\blivebearer/, basic: "maleGuppies" },
    ],
  },
  {
    id: "sex-ratio",
    group: "life",
    gloss: "How many females for each male, or how many males in a group.",
    ask: "How many females for each male?",
    basic: "sexRatio",
    variants: [
      { words: /\bbettas?\b/, basic: "bettaPair" },
      { when: "malawi", basic: "cichlidRatio" },
      { words: /\b(malawis?|mbunas?|cichlids?)\b/, basic: "cichlidRatio" },
    ],
  },
  {
    id: "inbreeding",
    group: "life",
    gloss: "Brothers and sisters, or parents and young, live together or breed with each other.",
    ask: "Can brothers and sisters live together?",
    basic: "inbreeding",
  },
  {
    id: "crossbreed",
    group: "life",
    gloss:
      "Will two kinds or colours breed with each other, and what do the young look like. Whether they get along is live-together.",
    ask: "Can two kinds breed with each other?",
    basic: "crossbreed",
    variants: [
      {
        words:
          /^(?=.*\b(shrimps?|cherry|reds?|blues?)\b).*\b(crystals?|bees?|caridina|tigers?|taiwan)\b/,
        ask: "Do bee shrimp breed with cherry shrimp?",
        basic: "beeCherry",
      },
      {
        words: /\b(guppy|guppies|guppys|endlers?)\b/,
        ask: "Do guppies breed with Endlers?",
        basic: "guppyEndler",
      },
      {
        words: /\bshrimps?\b/,
        ask: "What if I mix shrimp colours?",
        basic: "shrimpColours",
      },
    ],
  },
  {
    id: "raise-young",
    group: "life",
    gloss:
      "How to bring up young fish: their tank, water and care. Food alone is fry-food, and saving them from the adults is babies.",
    ask: "How do I raise baby fish?",
    basic: "raiseYoung",
    variants: [
      { words: /\bshrimps?\b/, ask: "How do I raise baby shrimp?", basic: "shrimpBabies" },
    ],
  },
  {
    id: "young-return",
    group: "life",
    gloss: "When young fish are big enough to join the adults.",
    ask: "When can baby fish join the adults?",
    basic: "youngReturn",
  },
  {
    id: "move-mother",
    group: "life",
    gloss:
      "Does a pregnant fish or a mother with eggs have to be moved or put in a breeding box. A cichlid with eggs in its mouth is mouthbrooding.",
    ask: "Do I need to move the mother?",
    basic: "moveMother",
    variants: [
      { words: /\bshrimps?\b/, ask: "Do I need to move a shrimp with eggs?", basic: "moveShrimp" },
      { words: /\blivebearer/, basic: "moveLivebearer" },
    ],
  },
  {
    id: "mouthbrooding",
    group: "life",
    gloss:
      "A cichlid is holding eggs or young in its mouth: strip her, feed her, how long until she spits them out.",
    ask: "My cichlid is holding. What now?",
    basic: "holding",
    variants: [
      {
        words: /\b(how long|when|how many (days|weeks))\b/,
        ask: "How long do cichlids hold their eggs?",
        basic: "holdingTime",
      },
    ],
  },
  {
    id: "hold-animal",
    group: "life",
    gloss: "Pick the animal up, stroke or touch it for fun. Catching it to move it is catch-fish.",
    ask: "Can I hold my animal?",
    basic: "holdFish",
    variants: [{ words: /\bamphibian\b/, ask: "Can I hold {animal}?", basic: "holdAmphibian" }],
  },
  /* ---- signs: illness, injury, death and pests */
  {
    id: "looks-ill",
    group: "signs",
    gloss: "Something is wrong, it acts strange or looks ill, but no clear sign is given.",
    ask: "What is wrong with my fish?",
    as: "{mine} look sick",
    asAll: "my fish looks sick",
  },
  {
    id: "not-eating",
    group: "signs",
    gloss:
      "An animal stopped eating or spits its food out. One bought this week is new-fish-hides.",
    ask: "Why is my fish not eating?",
    as: "{mine} are not eating",
    asAll: "my fish is not eating",
  },
  {
    id: "hiding",
    group: "signs",
    gloss: "An animal that has lived here for a while hides all the time.",
    ask: "Why does my fish hide?",
    as: "{mine} are hiding all the time",
    asAll: "my fish is hiding all the time",
    variants: [
      {
        words:
          /\b(dark|darker|black|pale|corner|clamped|not eat\w*|(wont|doesnt|stopped|isnt) eat\w*|breath\w*|thin|skinny)\b/,
        ask: "Why does my fish hide and look dark?",
        basic: "darkHiding",
      },
    ],
  },
  {
    id: "lies-on-bottom",
    group: "signs",
    gloss: "Lies on the bottom, hardly moves, is weak or slow.",
    ask: "Why does my fish lie on the bottom?",
    as: "{mine} are lying on the bottom",
    asAll: "my fish is lying on the bottom",
    variants: [
      {
        when: "toxic",
        as: "{mine} are lying on the bottom",
        asAll: "my fish is lying on the bottom",
      },
      {
        words:
          /^(?!.*\b(bottom|clamped|not eat\w*|wont eat|breath\w*|gasp\w*|weak|ill|sick)\b)(?=.*\bbettas?\b).*\b(leaf|leaves)\b/,
        ask: "Why does my betta rest on a leaf?",
        basic: "bettaRest",
      },
    ],
  },
  {
    id: "gasping",
    group: "signs",
    gloss:
      "Hangs or gasps at the surface, breathes fast or heavily, also catfish that dash up for air.",
    ask: "Why does my fish gasp at the surface?",
    as: "{mine} are gasping at the surface",
    asAll: "my fish is gasping at the surface",
    variants: [
      { when: "toxic", as: "{mine} are gasping at the surface" },
      {
        words:
          /^(?!.*\b(gasp\w*|all (the time|day)|constant\w*|every|heav\w+|hard|fast|rapid\w*|gills?|red|ill|sick|dying|dead)\b).*\b(cory|corys|cories|corydoras)\b/,
        ask: "Why do my corydoras swim to the top?",
        basic: "corydorasAir",
      },
    ],
  },
  {
    id: "upside-down",
    group: "signs",
    gloss: "Swims upside down or on its side, floats or cannot stay level.",
    ask: "Why does my fish swim upside down?",
    as: "{mine} are swimming upside down",
    asAll: "my fish is swimming upside down",
    variants: [{ words: /\bshrimps?\b/, problem: "shrimp-failed-molt" }],
  },
  {
    id: "clamped-fins",
    group: "signs",
    gloss: "Holds its fins close to the body.",
    ask: "Why are my fish’s fins clamped?",
    as: "{mine} have clamped fins",
    asAll: "my fish has clamped fins",
    variants: [
      {
        words:
          /\bshimm\w*\b|\bon the spot\b|\b(wobbl|rock|shak|wiggl)\w*\b.*\b(place|spot|side to side)\b/,
        ask: "Why does my fish shimmy?",
        basic: "shimmy",
      },
    ],
  },
  {
    id: "rubbing",
    group: "signs",
    gloss: "Rubs or scratches against things, flashes.",
    ask: "Why does my fish rub on things?",
    as: "{mine} are scratching against things",
    asAll: "my fish is scratching against things",
  },
  {
    id: "darting",
    group: "signs",
    gloss: "Darts, twitches, swims in circles or crashes into things.",
    ask: "Why does my fish dart around?",
    as: "{mine} are darting around like crazy",
    asAll: "my fish is darting around like crazy",
    variants: [
      {
        words:
          /\bshimm\w*\b|\bon the spot\b|\b(wobbl|rock|shak|wiggl)\w*\b.*\b(place|spot|side to side)\b/,
        ask: "Why does my fish shimmy?",
        basic: "shimmy",
      },
    ],
  },
  {
    id: "pacing-glass",
    group: "signs",
    gloss: "Swims up and down along the glass again and again.",
    ask: "Why does my fish pace the glass?",
    as: "{mine} are glass surfing",
    asAll: "my fish is glass surfing",
  },
  {
    id: "white-spots",
    group: "signs",
    gloss:
      "White dots like salt on body or fins. Fluff is fluffy-growth, and one lump is lump. Eggs or dots on the glass are eggs.",
    ask: "What are the white spots on my fish?",
    as: "{mine} have white spots",
    asAll: "my fish has white spots",
    variants: [
      {
        words:
          /^(?=.*\bgoldfish\b).*\b(gill ?(covers?|plates?)|gills?|cheeks?|pimples?|front fins?|pectoral\w*)\b/,
        ask: "Why does my goldfish have white bumps on its gills?",
        basic: "breedingBumps",
      },
      { words: /\beyes?\b/, problem: "cloudy-eye" },
    ],
  },
  {
    id: "fluffy-growth",
    group: "signs",
    gloss: "White or grey fluff, cotton or fungus on the body or the mouth.",
    ask: "What is the fluff on my fish?",
    as: "{mine} have white fluff on the body",
    asAll: "my fish has white fluff on its body",
    variants: [
      // Without animals, or on a root, it is no illness.
      {
        words: /\b(\w*wood|roots?|branch\w*|logs?)\b/,
        ask: "What is the white fuzz on wood?",
        problem: "white-fuzz-on-wood",
      },
      {
        when: "empty",
        ask: "What is the white fuzz on wood?",
        problem: "white-fuzz-on-wood",
      },
      {
        words: /\b(mouth|lips?)\b/,
        ask: "Why is my fish’s mouth white?",
        as: "{mine} have white fluff on the mouth",
        asAll: "my fish has white fluff on its mouth",
      },
    ],
  },
  {
    id: "torn-fins",
    group: "signs",
    gloss:
      "Fins or tail are ragged, split, rotting or getting shorter. Whether they grow back is recover.",
    ask: "Why are my fish’s fins torn?",
    as: "{mine} have ragged fins",
    asAll: "my fish has ragged fins",
    variants: [
      {
        words: /\b(own (tail|fins?)|himself|herself|itself|tail ?bit\w*)\b/,
        ask: "Why does my betta bite its own tail?",
        basic: "tailBiting",
      },

      {
        words: /\b(ripped|bitten|bite|nipp\w*|chewed)\b/,
        ask: "My fish’s fins are bitten. What now?",
        problem: "physical-injury",
      },
    ],
  },
  {
    id: "swollen",
    group: "signs",
    gloss:
      "Swollen or bloated belly, scales that stick out. A belly full of young is pregnant. No droppings is constipated.",
    ask: "Why is my fish’s belly swollen?",
    as: "{mine} have a swollen belly",
    asAll: "my fish has a swollen belly",
    variants: [
      {
        words:
          /^(?=.*\blivebearer)(?!.*\b(scales?|pine ?cone|not eat\w*|wont eat|sick|ill|male|boy|he|his|him|bloat\w*|stringy|poo\w*|swollen|dropsy)\b).*\b(bell(y|ies)|fat|round|big|huge|massive|enormous)\b/,
        ask: "Is my fish pregnant?",
        basic: "pregnant",
      },

      {
        words: /\b(scales?|pine ?cone)\b/,
        ask: "Why do my fish’s scales stick out?",
        problem: "dropsy",
      },
      { words: /\bshrimps?\b/, as: "my shrimp looks sick" },
    ],
  },
  {
    id: "constipated",
    group: "signs",
    gloss: "No poo for days, constipation, whether a pea helps.",
    ask: "Is my fish constipated?",
    problem: "overfeeding-and-constipation",
  },
  {
    id: "stringy-poo",
    group: "signs",
    gloss: "White, clear or long stringy poo.",
    ask: "Why is my fish’s poo white?",
    problem: "white-stringy-faeces",
  },
  {
    id: "bulging-eye",
    group: "signs",
    gloss: "One or both eyes stick out.",
    ask: "Why is my fish’s eye bulging?",
    problem: "popeye",
  },
  {
    id: "cloudy-eye",
    group: "signs",
    gloss: "An eye is white, cloudy or blind.",
    ask: "Why is my fish’s eye cloudy?",
    problem: "cloudy-eye",
  },
  {
    id: "red-marks",
    group: "signs",
    gloss:
      "Red streaks, sores or bleeding on body, fins or gills, also brown gills. After a knock or bite it is wound.",
    ask: "Why does my fish have red marks?",
    as: "{mine} have red sores",
    asAll: "my fish has red sores",
    variants: [
      {
        words: /\bgills?\b.*\b(breath\w*|gasp\w*|fast)\b|\b(breath\w*|gasp\w*)\b.*\bgills?\b/,
        as: "my fish has red gills and is breathing fast",
      },
      {
        words: /\b(brown|chocolate)\b/,
        ask: "Why are my fish’s gills brown?",
        problem: "nitrite-poisoning",
      },
    ],
  },
  {
    id: "gold-dust",
    group: "signs",
    gloss: "A fine gold, yellow or rusty dust on the skin.",
    ask: "What is the gold dust on my fish?",
    problem: "velvet",
  },
  {
    id: "thin",
    group: "signs",
    gloss: "Gets thin or has a hollow belly, though it may still eat.",
    ask: "Why is my fish so thin?",
    as: "{mine} are getting skinny",
    asAll: "my fish is getting skinny",
  },
  {
    id: "lump",
    group: "signs",
    gloss: "A lump, bump or growth under or on the skin.",
    ask: "What is the lump on my fish?",
    as: "{mine} have a lump",
    asAll: "my fish has a lump",
  },
  {
    id: "lost-colour",
    group: "signs",
    gloss: "Colour fades or changes, turns pale, dark or white.",
    ask: "Why is my fish losing its colour?",
    as: "{mine} are losing their colour",
    asAll: "my fish is losing its colour",
    variants: [
      { when: "toxic", as: "{mine} are losing their colour" },
      {
        words:
          /\b(mornings?|at night|overnight|after dark|lights? (come|came|go|goes|is|are) on)\b/,
        ask: "Why is my fish pale in the morning?",
        basic: "paleMorning",
      },
    ],
  },
  {
    id: "bent-spine",
    group: "signs",
    gloss: "The back is bent or crooked.",
    ask: "Why is my fish’s back bent?",
    problem: "bent-spine",
  },
  {
    id: "head-holes",
    group: "signs",
    gloss: "Small pits or holes in the head, mostly in discus and other cichlids.",
    ask: "Why does my fish have holes in its head?",
    problem: "hole-in-the-head",
  },
  {
    id: "worms-on-fish",
    group: "signs",
    gloss:
      "Worms, bugs or parasites on the fish or out of its rear. In the water they are tiny-worms.",
    ask: "Are there worms on my fish?",
    as: "worms hanging out of my fish",
    variants: [
      {
        words: /\b(vent|anus|bum|butt|bottom|rear|behind|back ?side|poo|hang\w*|stick\w*)\b/,
        ask: "Why do worms hang out of my fish?",
        problem: "camallanus-worms",
      },
    ],
  },
  {
    id: "wound",
    group: "signs",
    gloss: "Hurt by a bite, a sharp stone or a knock, missing scales.",
    ask: "How do I treat a wound?",
    problem: "physical-injury",
  },
  {
    id: "jumped-out",
    group: "signs",
    gloss: "An animal lies or lay on the floor outside the tank. Whether it can happen is lid.",
    ask: "My fish jumped out. What now?",
    as: "my fish jumped out of the tank",
    variants: [
      {
        words: /\bshrimps?\b/,
        ask: "Why do my shrimp climb out?",
        basic: "shrimpClimb",
      },
    ],
  },
  {
    id: "fighting",
    group: "signs",
    gloss:
      "Animals in the tank fight, chase, bully or nip fins now. Whether two kinds would get along is live-together.",
    ask: "How do I stop my fish fighting?",
    as: "my fish are fighting what do i do",
    variants: [
      {
        words: /^(?=.*\bgoldfish\b).*\b(nudg\w*|belly|bellies|vent|bum|bottom|behind|rear)\b/,
        ask: "Why does my goldfish chase the other?",
        basic: "goldfishSpawning",
      },
      {
        words:
          /\bnip\w*\b|\b(shred\w*|bit(e|es|ing|ten)|chew\w*|rip\w*|tear\w*)\b.*\b(fins?|tails?)\b/,
        ask: "How do I stop fin nipping?",
        problem: "fin-nipping",
      },
    ],
  },
  {
    id: "one-died",
    group: "signs",
    gloss:
      "One animal has died: what to do now, why, are the others safe. Several or again and again is many-died.",
    ask: "One of my fish died. What now?",
    basic: "deadFish",
    variants: [
      { when: "toxic", as: "my fish died" },
      { words: REPLACING, ask: "When can I replace a dead fish?", basic: "replaceDead" },
    ],
  },
  {
    id: "many-died",
    group: "signs",
    gloss:
      "Several died, or one after another keeps dying. Fish bought this week are new-fish-die.",
    ask: "Why do my fish keep dying?",
    problem: "sudden-mass-death",
    variants: [
      { when: "toxic", as: "my fish keep dying" },
      { words: REPLACING, ask: "When can I buy new fish again?", basic: "replaceDead" },
      { words: /^(?!.*\b(why|keep)\b).*\bshrimps?\b/, as: "my shrimp are dying" },
      { words: /\bshrimps?\b/, ask: "Why do my shrimp keep dying?", basic: "shrimpDying" },
    ],
  },
  {
    id: "new-fish-die",
    group: "signs",
    gloss: "Fish die within days of being bought.",
    ask: "Why do my new fish die?",
    problem: "new-fish-dying",
  },
  {
    id: "moult-trouble",
    group: "signs",
    gloss:
      "A shrimp is stuck in its old shell, has a white ring or cannot moult. An empty shell is asleep-or-dead.",
    ask: "Why can my shrimp not moult?",
    problem: "shrimp-failed-molt",
  },
  {
    id: "snail-shell",
    group: "signs",
    gloss: "A snail's shell is white, pitted or cracked.",
    ask: "Why is my snail’s shell damaged?",
    problem: "snail-shell-erosion",
  },
  {
    id: "missing-fish",
    group: "signs",
    gloss: "An animal is gone and cannot be found.",
    ask: "Where did my fish go?",
    basic: "missingFish",
  },
  {
    id: "recover",
    group: "signs",
    gloss:
      "It is very ill: will it live, can it be saved, what do I do first. Also whether fins grow back.",
    ask: "Can my fish be saved?",
    basic: "saveIt",
    variants: [
      {
        words: /\b(fins?|tails?)\b|\bgrow\w* back\b/,
        ask: "Will the fins grow back?",
        basic: "finsRegrow",
      },
    ],
  },
  {
    id: "about-illness",
    group: "signs",
    gloss: "An illness or pest called by its name: what it is and how it is treated.",
    ask: "What should I do about {problem}?",
    without: "looks-ill",
  },
  {
    id: "which-medicine",
    group: "signs",
    gloss:
      "Which medicine to use, whether to use one at all, is it safe with shrimp, snails or plants. Salt is salt.",
    ask: "Which medicine should I use?",
    as: "should i treat with medicine to be safe",
    variants: [
      ...COPPER,
      {
        words:
          /\b(safe|harm\w*|hurt|kill\w*|ok|okay|with)\b.*\b(shrimps?|snails?)\b|\b(shrimps?|snails?)\b.*\b(safe|harm\w*|hurt|kill\w*|die|ok|okay|survive)\b/,
        ask: "Is medicine safe for shrimp?",
        basic: "medicineShrimp",
      },
    ],
  },
  {
    id: "salt",
    group: "signs",
    gloss: "Should aquarium salt go in the tank, as a cure or always.",
    ask: "Should I add salt to the tank?",
    basic: "salt",
    variants: [
      {
        words: /\b(ich|ick|white spots?)\b/,
        ask: "Does salt cure white spot?",
        basic: "saltForIch",
      },
      {
        words: /\b(malawi|tanganyika|mbuna)\b/,
        ask: "Do rift lake cichlids need salt?",
        basic: "lakeSalt",
      },
    ],
  },
  {
    id: "isolate",
    group: "signs",
    gloss: "Should the sick fish be moved to a tank of its own. New fish are quarantine.",
    ask: "Should I separate a sick fish?",
    basic: "isolateSick",
    variants: [
      {
        words: /\b(bucket|tub|bowl|jar|box)\b/,
        ask: "Can I keep a sick fish in a bucket?",
        basic: "bucket",
      },
    ],
  },
  {
    id: "catching",
    group: "signs",
    gloss: "Will the other fish catch it, or can people.",
    ask: "Can my other fish catch it?",
    basic: "catching",
    variants: [
      {
        words: /\b(siphon\w*|mouth|swallow\w*)\b/,
        ask: "Is it safe to siphon by mouth?",
        basic: "siphonByMouth",
      },
      {
        words:
          /\b(sore|rash|itch\w*|swollen|infected|red|cut)\b.*\b(hands?|fingers?|arms?|skin)\b|\b(hands?|fingers?|arms?|skin)\b.*\b(sore|rash|itch\w*|swollen|infected|red)\b/,
        ask: "My hand is sore after cleaning the tank. What now?",
        basic: "soreHand",
      },
      {
        words:
          /\b(me|us|i|people|humans?|person|hands?|child(ren)?|kids?|son|daughter|baby|family|cats?|dogs?)\b(?! (sick|ill) fish\b)(?!.*\bother fish\b)/,
        ask: "Can people catch fish diseases?",
        basic: "peopleIll",
      },
    ],
  },
  {
    id: "medicine-how",
    group: "signs",
    gloss:
      "How to use a medicine that is there already: the dose, how long, carbon, light, water changes in between. Which one to take is which-medicine.",
    ask: "How do I use a fish medicine?",
    basic: "medicineHow",
    variants: [...COPPER, { when: "shelled", basic: "medicineShrimp" }],
  },
  {
    id: "vet",
    group: "signs",
    gloss: "Is there a vet for fish, how to find one, what to bring.",
    ask: "How do I find a vet for fish?",
    basic: "vet",
  },
  {
    id: "catch-fish",
    group: "signs",
    gloss:
      "How to catch or hold a fish, with a net, a trap or a jar, also one that hides or is caught in the net. Whether they come out for a water change is change-fish-out.",
    ask: "How do I catch a fish?",
    basic: "catchFish",
    variants: [
      {
        words: /\b(stuck|caught in|tangled|trapped|snagged|wedged|spines?)\b/,
        ask: "How do I free a fish that is stuck?",
        basic: "freeFish",
      },
    ],
  },
  {
    id: "euthanasia",
    group: "signs",
    gloss: "The fish suffers and will not recover: how to end it kindly.",
    ask: "How do I end a fish’s suffering?",
    basic: "euthanasia",
  },
  {
    id: "dead-body",
    group: "signs",
    gloss: "What to do with a dead fish: bin, bury or flush.",
    ask: "Can I flush a dead fish?",
    basic: "flush",
  },
  {
    id: "snail-plague",
    group: "signs",
    gloss:
      "Small snails that nobody wanted: too many of them, where they came from, what eats them.",
    ask: "How do I get rid of snails?",
    variants: [
      { words: /\b(eats?|eaters?|assassin\w*)\b/, ask: "What eats snails?", basic: "snailEaters" },
      {
        words:
          /\b(come|came|from|appeared|suddenly|turned up|showed up|never (bought|added))\b(?!.*\brid\b)/,
        ask: "Where did these snails come from?",
        basic: "snailsArrived",
      },
    ],
  },
  {
    id: "tiny-worms",
    group: "signs",
    gloss: "Tiny worms or bugs in the water, on the glass or in the gravel.",
    ask: "What are the tiny worms in my tank?",
    as: "tiny white worms on the glass",
    variants: [
      {
        words:
          /^(?!.*\bworms?\b).*\b(bugs?|insects?|fleas?|jump\w*|hop\w*|dart\w*|specks?|dots?)\b/,
        ask: "What are the tiny bugs in my water?",
        problem: "copepods-cyclops",
      },
    ],
  },
  {
    id: "ill-after-change",
    group: "signs",
    gloss: "Animals act strange or die right after a water change.",
    ask: "Why are my fish ill after a water change?",
    problem: "chlorine-chloramine-poisoning",
    variants: [{ words: /\bshrimps?\b/, problem: "shrimp-deaths-after-water-change" }],
  },

  {
    id: "what-now",
    group: "signs",
    gloss:
      "What to do about the trouble that was just named: what do I do, how do I fix it, what first. Jobs for the week are jobs.",
    ask: "What should I do first?",
    basic: "firstSteps",
    variants: [
      { when: "planning", basic: "startHere" },
      { when: ["cycling", "empty"], as: "how do i cycle my tank" },
      { when: "toxic", as: "what do i need to do this week" },
      { when: "fresh", as: "what do i need to do this week" },
    ],
  },
  {
    id: "how-urgent",
    group: "signs",
    gloss: "Is it an emergency, can it wait, how fast must I act.",
    ask: "Is it an emergency?",
    basic: "emergency",
    variants: [
      { when: "toxic", as: "is my water safe" },
      { when: ["fresh", "stocked"], as: "how is my tank" },
    ],
  },
  {
    id: "watch-for",
    group: "signs",
    gloss: "What to look out for in the next days, how to know that it gets worse.",
    ask: "What should I watch for?",
    basic: "watchFor",
  },
  {
    id: "treat-all",
    group: "signs",
    gloss: "Does the whole tank have to be treated, or the sick one alone.",
    ask: "Do I have to treat the whole tank?",
    basic: "treatAll",
  },
  {
    id: "others-die",
    group: "signs",
    gloss: "Are the others in danger, will they die too. Catching an illness is catching.",
    ask: "Will the others die too?",
    basic: "othersSafe",
  },
  {
    id: "my-fault",
    group: "signs",
    gloss: "Did I do something wrong, is it my fault, guilt.",
    ask: "Did I do something wrong?",
    basic: "myFault",
    variants: [{ when: "toxic", basic: "faultToxic" }],
  },
  {
    id: "harmful",
    group: "signs",
    gloss:
      "Is the thing that was just named bad or dangerous for the animals: fuzz, worms, snails, algae, a film.",
    ask: "Is {problem} harmful?",
    without: "library",
  },
  {
    id: "get-rid",
    group: "signs",
    gloss: "How to be rid of the thing that was just named: worms, fuzz, spots, algae.",
    ask: "How do I get rid of {problem}?",
    without: "library",
  },
  {
    id: "eats-it",
    group: "signs",
    gloss: "Will an animal eat the thing that was just named: algae, fuzz, worms, snails.",
    ask: "What eats {problem}?",
    without: "clean-up-crew",
  },
  {
    id: "hunter",
    group: "signs",
    gloss:
      "Which of the animals here eats or kills the others: who is eating my shrimp. Where one went is missing-fish.",
    ask: "Which of my fish eats the others?",
    basic: "hunter",
  },
  /* ---- water: values, tests, changes and what it looks like */
  {
    id: "water-ok",
    group: "water",
    gloss:
      "Is my water safe, what does my last test say. What the values should be is right-water.",
    ask: "Is my water safe?",
    variants: [NITRITE_CYCLING],
  },
  {
    id: "right-water",
    group: "water",
    gloss:
      "Which values the water should have, for this tank or for one kind, with no single value named.",
    ask: "What water do {animal} need?",
    askAll: "What should my water values be?",
    asAll: "What water quality do my animals need?",
    variants: [{ when: ["empty", "none"], basic: "safePh" }],
  },
  {
    id: "right-temperature",
    group: "water",
    gloss: "How warm the water should be. Too warm or too cold now is too-warm or too-cold.",
    ask: "What temperature do {animal} need?",
    askAll: "What temperature should my tank be?",
  },
  {
    id: "too-warm",
    group: "water",
    gloss: "The water is too warm or a heat wave comes: how to cool it.",
    ask: "How do I cool my tank down?",
    basic: "heatWave",
  },
  {
    id: "too-cold",
    group: "water",
    gloss: "The water is too cold or the heater does not heat.",
    ask: "Why is my tank too cold?",
    problem: "heater-not-heating",
  },
  {
    id: "lower-value",
    group: "water",
    gloss:
      "Ammonia, nitrite, nitrate, pH, GH or KH is too high: how to bring it down. Where it comes from is why-high.",
    ask: "How do I lower my {value}?",
    variants: [
      GASPING,
      {
        words: /^(?=.*\bph\b).*\b(wood|driftwood|peat|leaves|leaf)\b/,
        ask: "Does wood lower pH?",
        basic: "woodPh",
      },
      {
        words: /\b(prime|conditioner|dechlorinator|remover|binder|product|chemicals?)\b/,
        ask: "Does ammonia remover work?",
        basic: "ammoniaBinder",
      },
    ],
  },
  {
    id: "raise-value",
    group: "water",
    gloss:
      "pH, GH or KH is too low, or a planted tank has no nitrate: how to bring it up. Ammonia for the filter is cycle-ammonia.",
    ask: "How do I raise my {value}?",
    variants: [
      { words: /\b(ammonia|nitrites?)\b/, when: ["cycling", "empty"], basic: "moreAmmonia" },
      { words: /\bnitrates?\b/, basic: "fertiliserDose" },
    ],
  },
  {
    id: "why-high",
    group: "water",
    gloss:
      "Why ammonia, nitrite, nitrate or pH is high or keeps coming back, also whether it comes from the tap.",
    ask: "Why is my {value} high?",
    variants: [
      NITRITE_CYCLING,

      GASPING,
      { words: /\bph\b/, basic: "highPh" },
      { words: /\btap\b/, ask: "Is my tap water the problem?", basic: "tapProblem" },
    ],
  },
  {
    id: "ph-falls",
    group: "water",
    gloss: "The pH drops by itself or does not stay the same.",
    ask: "Why does my pH keep falling?",
    basic: "fallingPh",
    variants: [
      {
        words: /\b(wood|driftwood|peat|leaves|leaf)\b/,
        ask: "Does driftwood change my pH?",
        basic: "woodPh",
      },
      { words: /\bcrash\w*\b/, ask: "My pH has crashed. What now?", problem: "ph-crash" },
    ],
  },
  {
    id: "right-value",
    group: "water",
    gloss:
      "What one named value should be, how much of it is too much. Whether my own reading is fine is water-ok.",
    ask: "What should my {value} be?",
    without: "right-water",
    variants: [
      { words: /\b(ammonia|nitrites?)\b/, basic: "zero" },
      { words: /\bnitrates?\b/, basic: "rightNitrate" },
      { words: /\bph\b/, when: "empty", basic: "safePh" },
      { words: /\bph\b/, as: "what ph should my tank be" },
    ],
  },
  {
    id: "value-harm",
    group: "water",
    gloss: "What ammonia, nitrite or nitrate does to fish, is it dangerous.",
    ask: "What does {value} do to fish?",
    without: "right-water",
    variants: [
      NITRITE_CYCLING,

      GASPING,
      { words: /\bammonia\b/, basic: "ammoniaHarm" },
      { words: /\bnitrites?\b/, basic: "nitriteHarm" },
      { words: /\bnitrates?\b/, basic: "nitrateHarm" },
      { words: /\bph\b/, basic: "safePh" },
      { words: /\b(kh|gh|hard\w*|soft\w*|alkalinity)\b/, as: "what is {value}" },
    ],
  },
  {
    id: "test-kit",
    group: "water",
    gloss: "Which tests or which kit to buy, are strips good enough.",
    ask: "Which water test should I buy?",
    basic: "testKit",
    variants: [{ words: /\bstrips?\b/, ask: "Are test strips good enough?", basic: "stripsOk" }],
  },
  {
    id: "test-how",
    group: "water",
    gloss: "How to test the water and read the colours.",
    ask: "How do I test my water?",
    basic: "testHow",
  },
  {
    id: "test-often",
    group: "water",
    gloss: "How often to test, and is it needed when the water looks clear.",
    ask: "How often should I test my water?",
    basic: "testOften",
    variants: [
      {
        words: /\b(clear|clean|really|need(ed)?|necessary|have to|bother|worth)\b(?!.*\boften\b)/,
        ask: "Do I really need to test my water?",
        basic: "testWhy",
      },
    ],
  },
  {
    id: "test-wrong",
    group: "water",
    gloss: "Can the test be wrong, two tests differ, the kit is old.",
    ask: "Can my test kit be wrong?",
    basic: "kitWrong",
  },
  {
    id: "water-change",
    group: "water",
    gloss:
      "How much water to change and how often, is a change due, also while cycling. The steps are change-how.",
    ask: "How much water should I change?",
    variants: [
      {
        words:
          /\b(two|2|twice|second|another)\b.*\b(changes?|day|today)\b|\bchange\b.*\b(twice|again)\b/,
        ask: "Can I do two water changes in a day?",
        basic: "twoChanges",
      },
    ],
  },
  {
    id: "change-how",
    group: "water",
    gloss: "How to do a water change step by step, how to start the siphon.",
    ask: "How do I do a water change?",
    basic: "changeHow",
    variants: [
      { words: /\bhose\w*\b/, ask: "Can I refill with a hose?", basic: "hose" },
      {
        words: /\b(mouth|suck\w*)\b/,
        ask: "Can I start the siphon by mouth?",
        basic: "siphonByMouth",
      },
      { words: /\bshrimps?\b/, ask: "How do I change water with shrimp?", basic: "shrimpChange" },
    ],
  },
  {
    id: "change-why",
    group: "water",
    gloss: "Why change water at all when there is a filter or the water is clear.",
    ask: "Why do I need to change water?",
    basic: "whyChange",
    variants: [
      {
        words: /\bfilter\w*\b/,
        ask: "Do I change water if I have a filter?",
        basic: "filterAndChange",
      },
      {
        words: /\b(clear|clean)\b/,
        ask: "Do I change water if it looks clear?",
        basic: "clearWater",
      },
    ],
  },
  {
    id: "change-skip",
    group: "water",
    gloss:
      "Missed a week, or may one water change be left out. Months without one is long-neglected.",
    ask: "Can I skip a water change?",
    basic: "skipChange",
  },
  {
    id: "change-all",
    group: "water",
    gloss: "Change all or nearly all the water at once.",
    ask: "Can I change all the water?",
    basic: "allWater",
  },
  {
    id: "long-neglected",
    group: "water",
    gloss: "No water change for months: how to begin again.",
    ask: "I have not changed water for months. What now?",
    basic: "neglected",
  },
  {
    id: "change-fish-out",
    group: "water",
    gloss: "Do the fish have to come out for a water change or a clean.",
    ask: "Do I take fish out for a water change?",
    basic: "fishOut",
  },
  {
    id: "change-temperature",
    group: "water",
    gloss: "How warm the new water must be, is cold or hot tap water fine.",
    ask: "How warm should the new water be?",
    basic: "sameTemperature",
    variants: [
      {
        words: /\b(hot|boiling|boiled|kettle)\b/,
        ask: "Can I use hot tap water?",
        basic: "hotWater",
      },
    ],
  },
  {
    id: "tap-water",
    group: "water",
    gloss:
      "Can tap water be used, does it need conditioner, does chlorine matter, is it enough to let it stand.",
    ask: "Can I use tap water?",
    basic: "tapWater",
    variants: [
      {
        words: /\bhow\b.*\b(dechlorinat\w*|remove|rid|out)\b|\bdechlorinate\b/,
        ask: "How do I dechlorinate tap water?",
        basic: "dechlorinate",
      },
      {
        words: /^(what|which|best)\b.*\bconditioner\b/,
        ask: "Which water conditioner should I use?",
        basic: "conditionerPick",
      },
      {
        words: /\b(conditioner|dechlorinat\w*|chlor\w*)\b/,
        ask: "Do I need water conditioner?",
        basic: "conditioner",
      },
      {
        words: /\b(stand|sit|overnight|24 hours|a day|let it|left out|leave)\b/,
        ask: "Can I let tap water stand overnight?",
        basic: "standingWater",
      },
    ],
  },
  {
    id: "conditioner-dose",
    group: "water",
    gloss: "How much conditioner to use, and can it be too much.",
    ask: "How much water conditioner do I use?",
    basic: "conditionerDose",
    variants: [
      {
        words: /\b(too much|extra|double|overdos\w*|more than)\b/,
        ask: "Can I use too much conditioner?",
        basic: "conditionerExtra",
      },
    ],
  },
  {
    id: "conditioner-forgotten",
    group: "water",
    gloss: "New water went in without conditioner.",
    ask: "I forgot the water conditioner. What now?",
    basic: "forgotConditioner",
  },
  {
    id: "other-water",
    group: "water",
    gloss: "Water that is not from the tap: rain, a river, a well, a bottle, distilled or RO.",
    ask: "Can I use pure RO water?",
    basic: "pureWater",
    variants: [
      {
        words:
          /^(?!.*\b(rain\w*|rivers?|ponds?|lakes?|streams?|well|bottled?|mineral|spring|distilled|only|pure|just)\b).*\b(worth|need|needed|necessary|have to|hassle|bother|must)\b/,
        ask: "Do I need RO water?",
        basic: "roNeeded",
      },

      {
        words: /\b(rain\w*|rivers?|ponds?|lakes?|streams?)\b/,
        ask: "Can I use rainwater?",
        basic: "rainWater",
      },
      {
        words: /\b(well|borehole|ground ?water)\b/,
        ask: "Can I use well water?",
        basic: "wellWater",
      },
      {
        words: /\b(bottled?|mineral|spring|drinking|distilled)\b/,
        ask: "Can I use bottled water?",
        basic: "bottledWater",
      },
    ],
  },
  {
    id: "top-up",
    group: "water",
    gloss: "The water level falls: is it normal, what to fill up with. Water on the floor is leak.",
    ask: "How do I replace evaporated water?",
    basic: "topUp",
    variants: [
      {
        words: /\b(how (high|full)|rim|brim|to the top)\b/,
        ask: "How high should the water be?",
        basic: "waterHeight",
      },
      {
        words: /\b(stop|slow|less|reduce|prevent|lid)\b/,
        ask: "How do I stop water evaporating?",
        basic: "evaporation",
      },
    ],
  },
  {
    id: "cloudy",
    group: "water",
    gloss:
      "White, milky or cloudy water. Green water is green-water, and brown water is brown-water.",
    ask: "Why is my water cloudy?",
    as: "the water has gone cloudy",
    variants: [{ when: ["cycling", "empty"], basic: "bloomCycling" }],
  },
  {
    id: "green-water",
    group: "water",
    gloss: "The water itself is green. Green on the glass is green-film.",
    ask: "Why is my water green?",
    problem: "green-water",
  },
  {
    id: "brown-water",
    group: "water",
    gloss: "Water like tea, yellow or brown, often from wood or leaves.",
    ask: "Why is my water brown?",
    problem: "tannin-stained-water",
    variants: [{ when: ["old-water", "stocked"], basic: "tiredWater" }],
  },
  {
    id: "blackwater",
    group: "water",
    gloss:
      "Making the water dark on purpose, with leaves, cones or peat. Brown water nobody wanted is brown-water.",
    ask: "How do I make blackwater?",
    basic: "blackwater",
  },
  {
    id: "oily-film",
    group: "water",
    gloss: "A film like oil on the surface.",
    ask: "What is the oily film on the water?",
    problem: "surface-film",
  },
  {
    id: "tiny-bubbles",
    group: "water",
    gloss:
      "Tiny bubbles in the water, on the glass or on the surface. From leaves it is pearling, and in the sand it is substrate-gas.",
    ask: "Why are there tiny bubbles everywhere?",
    problem: "microbubble-haze",
  },
  {
    id: "smell",
    group: "water",
    gloss: "The tank or the water smells.",
    ask: "Why does my tank smell?",
    basic: "smell",
  },

  {
    id: "tds",
    group: "water",
    gloss: "The TDS meter: what a reading means, is it too high or low for my animals.",
    ask: "What should my TDS be?",
    basic: "tds",
    variants: [
      { words: /\b(malawis?|cichlids?|livebearer|guppies|mollies|platies)\b/, basic: "tdsHard" },
      { when: "shelled", basic: "tdsShrimp" },
    ],
  },
  {
    id: "how-fast",
    group: "water",
    gloss: "How fast pH, hardness or temperature may change, how quickly I can bring it back.",
    ask: "How fast can I change my water values?",
    basic: "phSpeed",
    variants: [
      {
        words: /\b(temp\w*|degrees?|warm\w*|cool\w*|heat\w*|hot|cold)\b/,
        ask: "How fast can I change the temperature?",
        basic: "tempSpeed",
      },
    ],
  },
  {
    id: "bicarb-dose",
    group: "water",
    gloss: "How much bicarbonate or buffer to add for more KH.",
    ask: "How much bicarbonate do I add?",
    basic: "bicarbDose",
    variants: [{ when: "toxic", as: "how do i raise my kh" }],
  },
  {
    id: "conditioner-or-change",
    group: "water",
    gloss:
      "Is conditioner or a product enough against ammonia or nitrite, or is a water change needed too.",
    ask: "Is conditioner enough, or do I change water too?",
    basic: "changeToo",
  },
  {
    id: "lower-heat",
    group: "water",
    gloss:
      "Set the heater lower or higher on purpose, to save money or for the animals, often with the degrees. Too warm or too cold now is too-warm or too-cold.",
    ask: "Can I turn the heater down?",
    as: "what temperature should my tank be",
  },
  /* ---- start: cycling, the first fish and the order of things */
  {
    id: "set-up",
    group: "start",
    gloss:
      "How to begin with a tank: I bought one, what now, the steps, what goes in first. Cycling alone is cycle-how.",
    ask: "How do I set up a new tank?",
    basic: "startHere",
    variants: [
      {
        words:
          /\b(order|before the water|(go|goes|comes?|put) (in )?first|sand first|plants first|water first)\b/,
        ask: "Do plants or water go in first?",
        basic: "order",
      },
    ],
  },
  {
    id: "cycle-how",
    group: "start",
    gloss: "How to cycle a tank. What cycling means is word.",
    ask: "How do I cycle my tank?",
  },
  {
    id: "cycle-needed",
    group: "start",
    gloss: "Must a tank be cycled, can it be skipped, what happens without it.",
    ask: "Do I have to cycle the tank?",
    basic: "skipCycle",
  },
  {
    id: "cycle-how-long",
    group: "start",
    gloss: "How long cycling takes, how much longer, why so long.",
    ask: "How long does it take to cycle a tank?",
    variants: [
      { words: /\bwhy\b/, ask: "Why does cycling take so long?", basic: "whyCycleLong" },
      { when: "cycling", as: "can i add fish now" },
    ],
  },
  {
    id: "cycle-faster",
    group: "start",
    gloss: "How to speed cycling up.",
    ask: "Can I speed up the cycle?",
  },
  {
    id: "cycle-done",
    group: "start",
    gloss: "How to know that cycling is over. Whether fish can go in now is fish-now.",
    ask: "How do I know when the tank is cycled?",
    basic: "cycleDone",
    variants: [{ when: ["cycling", "moved-in"], basic: "cycleDoneFish" }],
  },
  {
    id: "fish-now",
    group: "start",
    gloss:
      "Is the tank ready, can fish go in now, today or on the first day, when can they. With a kind named it is add-these.",
    ask: "Can I add fish now?",
  },
  {
    id: "cycle-ammonia",
    group: "start",
    gloss:
      "Feeding the filter while cycling: which ammonia, how much, how often again, or fish food in its place.",
    ask: "How much ammonia do I add for cycling?",
    basic: "moreAmmonia",
    variants: [
      {
        words: /^(?!.*\b(fish ?food|flakes?|prawns?)\b).*\b(feed|feeding|fed)\b/,
        when: "empty",
        ask: "Do I have to feed an empty tank?",
        basic: "feedEmpty",
      },

      {
        words: /^(can|could|may|should|is it (ok|okay|safe|fine))\b.*\bammonia\b/,
        ask: "Can I use bottled ammonia?",
        basic: "bottledAmmonia",
      },
      {
        words: /\b(fish ?food|flakes?|prawns?|food)\b/,
        ask: "Can I cycle with fish food?",
        basic: "fishFoodCycle",
      },
      {
        words:
          /\b(which|what kind|what sort|buy|bottled?|household|cleaning|chemist|pharmacy|shop)\b/,
        ask: "Which ammonia can I use for cycling?",
        basic: "whichAmmonia",
      },
    ],
  },
  {
    id: "cycle-no-nitrite",
    group: "start",
    gloss: "Cycling, and nitrite or nitrate still reads zero.",
    ask: "Why is there no nitrite yet?",
    basic: "earlyNitrite",
  },
  {
    id: "cycle-stuck",
    group: "start",
    gloss: "The cycle does not go on: ammonia or nitrite has not fallen for weeks.",
    ask: "Why has my cycle stalled?",
    basic: "stalledCycle",
    // With animals in the water, their safety comes before the cycle.
    variants: [
      {
        words: /\bph\b.*\b[4-6]([.,]\d)?\b|\bph\b.*\b(drop\w*|fell|fall\w*|crash\w*|low)\b/,
        when: ["cycling", "empty"],
        basic: "stalledPh",
      },
      { when: "toxic", as: "is my water safe" },
    ],
  },
  {
    id: "cycle-with-fish",
    group: "start",
    gloss: "Cycle with fish in the tank, or fish are in and the tank was never cycled.",
    ask: "Can I cycle with fish in the tank?",
    basic: "fishInCycle",
    variants: [
      {
        words:
          /\b(already|have fish|got fish|are in|didnt know|never|too late|without cycling|wasnt)\b/,
        ask: "My fish are in an uncycled tank. What now?",
        basic: "untilZero",
      },
    ],
  },
  {
    id: "cycle-plants",
    group: "start",
    gloss: "Plants before or during the cycle.",
    ask: "Can I plant before the cycle ends?",
    basic: "plantsFirst",
    variants: [
      {
        words: /\bdry ?start\w*\b/,
        ask: "What is the dry start method?",
        intent: "define",
        as: "what is the dry start method",
      },
    ],
  },
  {
    id: "cycle-running",
    group: "start",
    gloss: "Do the heater, the filter and the light have to be on while cycling.",
    ask: "Do I run heater and filter while cycling?",
    basic: "cycleWarm",
    variants: [
      { words: /\blights?\b/, ask: "Do I need the light on while cycling?", basic: "lightCycle" },
    ],
  },
  {
    id: "bottled-bacteria",
    group: "start",
    gloss: "Do bacteria from a bottle work, does the tank need them.",
    ask: "Do bottled bacteria work?",
    basic: "bottledBacteria",
    variants: [{ words: /\badd\b(?! (it|bacteria|them)\b).*\bfish\b/, as: "Can I add fish now?" }],
  },
  {
    id: "used-filter",
    group: "start",
    gloss: "Filter sponge, gravel or water from a running tank to start a new one.",
    ask: "Can I use an old filter to start?",
    basic: "usedFilter",
    variants: [
      {
        words: /\b(gravel|sand|substrate)\b/,
        ask: "Does old gravel help a new tank?",
        basic: "seedGravel",
      },
      { words: /\bwater\b/, ask: "Does old tank water help a new tank?", basic: "oldWater" },
    ],
  },
  {
    id: "add-at-once",
    group: "start",
    gloss: "How many fish at a time, and how long to wait between groups.",
    ask: "How many fish can I add at once?",
    basic: "addAtOnce",
    variants: [{ when: "toxic", as: "Can I add fish now?" }],
  },
  {
    id: "add-first",
    group: "start",
    gloss: "Which of the planned animals goes in first and which last.",
    ask: "Which fish should I add first?",
    basic: "stockingOrder",
    variants: [{ when: "toxic", as: "Can I add fish now?" }],
  },
  {
    id: "introduce",
    group: "start",
    gloss:
      "How to move new animals from the bag into the tank, how long it floats, what about its water.",
    ask: "How do I put new fish in?",
    basic: "bagTime",
    variants: [
      { when: "toxic", as: "Can I add fish now?" },
      { words: /^(can|could|may|should|when)\b(?!.*\bhow\b).*\badd\b/, as: "Can I add fish now?" },
      {
        words:
          /\b(bag|shop|store) water\b|\bwater (from|in|of) the (bag|shop|store)\b|\b(pour|dump|tip)\b/,
        ask: "Can the bag water go in?",
        basic: "bagWater",
      },
      { words: /\bshrimps?\b/, ask: "How do I put new shrimp in?", basic: "shrimpArrive" },
      {
        words: /\b(home|do i do|straight|first)\b/,
        ask: "New fish are here. What do I do first?",
        basic: "newArrivals",
      },
    ],
  },
  {
    id: "quarantine",
    group: "start",
    gloss:
      "Do new fish need a tank of their own first, for how long, and what if there is none. A sick fish is isolate.",
    ask: "Do I need to quarantine new fish?",
    basic: "quarantine",
    variants: [
      {
        words:
          /\b(no|dont have|havent|without|only (one|have)|second|spare|another|extra)\b.*\btanks?\b/,
        ask: "Can I quarantine without a second tank?",
        basic: "noSpareTank",
      },
    ],
  },

  /* ---- plants and algae */
  {
    id: "plant-ideas",
    group: "plants",
    gloss:
      "Which plants suit this tank, also with a wish: easy, red, floating, for the front or back, a carpet, moss, fast, for little light or without CO2.",
    ask: "Which plants would grow in my tank?",
    as: "What plants should I get?",
  },
  {
    id: "plants-with",
    group: "plants",
    gloss:
      "Plants that suit a certain animal or that it leaves alone. Plants already eaten are plants-eaten.",
    ask: "Which plants can I keep with {animal}?",
    askAll: "Which plants will my fish not eat?",
    intent: "suggest-plants",
    variants: [
      { words: /\bshrimps?\b/, basic: "shrimpPlants" },
      { words: /\b(malawis?|tanganyika\w*|mbunas?|rift lake)\b/, basic: "lakePlants" },
    ],
  },
  {
    id: "jungle-look",
    group: "plants",
    gloss: "A wild, dense, natural look like a jungle or a forest.",
    ask: "How do I make it look like a jungle?",
    basic: "jungle",
  },
  {
    id: "plants-needed",
    group: "plants",
    gloss: "Do fish need live plants, is a tank without plants or with plastic ones fine.",
    ask: "Do fish need live plants?",
    basic: "plantsForFish",
    variants: [
      {
        words: /\b(fake|plastic|silk|artificial)\b/,
        ask: "Are fake plants fine?",
        basic: "fakePlants",
      },
    ],
  },
  {
    id: "cheap-plants",
    group: "plants",
    gloss: "Where to get plants for little or no money.",
    ask: "Where do I get cheap plants?",
    basic: "cheapPlants",
  },
  {
    id: "grow-this",
    group: "plants",
    gloss: "Will a named plant grow in this tank, may I add it.",
    ask: "Will {plant} grow in my tank?",
    without: "plant-ideas",
  },
  {
    id: "plant-this",
    group: "plants",
    gloss: "Where and how to plant, deep or shallow, also a named plant.",
    ask: "How do I plant {plant}?",
    askAll: "How do I plant aquarium plants?",
    variants: [{ when: "none", basic: "plantHow" }],
  },
  {
    id: "plant-pot",
    group: "plants",
    gloss: "Leave plants in the pot and the wool, or take them out.",
    ask: "Do I take plants out of the pot?",
    basic: "plantPot",
  },
  {
    id: "tie-plants",
    group: "plants",
    gloss: "Anubias, Java fern or moss on wood or stone: tie, glue or bury.",
    ask: "How do I fix plants to wood?",
    basic: "rhizome",
    variants: [{ words: /\bmoss(es)?\b/, ask: "How do I fix moss to wood?", basic: "mossThin" }],
  },
  {
    id: "plants-float-up",
    group: "plants",
    gloss: "Plants come loose and float up.",
    ask: "How do I stop plants floating up?",
    basic: "loosePlants",
    variants: [
      {
        words: /\b(carpets?|carpeting|monte carlo|hc|cuba|glosso\w*|hairgrass|mat|sheet|lawn)\b/,
        ask: "Why does my carpet lift off?",
        basic: "carpetLifts",
      },

      {
        words:
          /\b(bottom|lower|old(er|est)?) (lea(f|ves)|half|parts?|ones)\b|\b(bare|naked) (stems?|bottoms?|at|down)\b|\b(further|low|lower) down\b|\bat the bottom\b/,
        ask: "Why do the lower leaves fall off?",
        basic: "lowerLeaves",
      },
    ],
  },
  {
    id: "trim-plants",
    group: "plants",
    gloss: "When and how to cut plants, make more from cuttings, take dead leaves off.",
    ask: "How do I trim my plants?",
    basic: "trimming",
    variants: [
      {
        words: /\b(dead|dying|rott\w+|brown|yellow|old) lea(f|ves)\b/,
        ask: "Should I remove dead leaves?",
        basic: "deadLeaves",
      },
      {
        words: /\b(vallis\w*|swords?|crypt\w*|rosettes?|sagittaria|anubias|ferns?)\b/,
        ask: "How do I trim swords and vallisneria?",
        basic: "trimRosette",
      },
    ],
  },
  {
    id: "plants-melt",
    group: "plants",
    gloss: "Leaves go soft or see-through and fall apart, mostly after planting.",
    ask: "Why are my plants melting?",
    problem: "new-plant-melt",
    variants: [{ words: /\bcrypt\w*\b/, problem: "crypt-melt" }],
  },
  {
    id: "plants-yellow",
    group: "plants",
    gloss: "Leaves turn yellow or pale.",
    ask: "Why are the leaves turning yellow?",
    as: "my plants have yellow leaves",
    variants: [
      TWISTED,
      {
        words: /\b(veins?|new(est)? (lea(f|ves)|growth)|top leaves|tips?|white)\b/,
        ask: "Why are the new leaves pale?",
        problem: "iron-deficiency",
      },
      {
        words: /\b(old(er|est)?|lower|bottom) (lea(f|ves)|ones)\b/,
        ask: "Why are the old leaves turning yellow?",
        problem: "nitrogen-deficiency",
      },

      {
        words: /\banubias\b/,
        ask: "Why is my Anubias turning yellow?",
        problem: "anubias-rhizome-rot",
      },
      {
        words: /\bred\b.*\b(green|fad\w*|colou?r|brown)\b/,
        ask: "Why do my red plants turn green?",
        basic: "redPlants",
      },
    ],
  },
  {
    id: "plants-dying",
    group: "plants",
    gloss: "Plants turn brown or black, rot or die.",
    ask: "Why are my plants dying?",
    basic: "plantDying",
    variants: [
      {
        words:
          /\b(bottom|lower|old(er|est)?) (lea(f|ves)|half|parts?|ones)\b|\b(bare|naked) (stems?|bottoms?|at|down)\b|\b(further|low|lower) down\b|\bat the bottom\b/,
        ask: "Why do the lower leaves fall off?",
        basic: "lowerLeaves",
      },

      TWISTED,
    ],
  },
  {
    id: "plants-holes",
    group: "plants",
    gloss: "Small holes or dark spots in the leaves. Bites are plants-eaten.",
    ask: "Why do the leaves have holes?",
    as: "my plants have holes in the leaves",
    variants: [
      TWISTED,

      {
        words: /\bjava fern\b.*\b(spots?|dots?|bumps?)\b|\b(spots?|dots?|bumps?)\b.*\bjava fern\b/,
        ask: "What are the spots on my Java fern?",
        problem: "java-fern-black-spots",
      },
    ],
  },
  {
    id: "plants-slow",
    group: "plants",
    gloss: "Plants do not grow, or grow long and thin with few leaves.",
    ask: "Why do my plants not grow?",
    basic: "slowPlants",
    variants: [
      {
        words:
          /\b(bottom|lower|old(er|est)?) (lea(f|ves)|half|parts?|ones)\b|\b(bare|naked) (stems?|bottoms?|at|down)\b|\b(further|low|lower) down\b|\bat the bottom\b/,
        ask: "Why do the lower leaves fall off?",
        basic: "lowerLeaves",
      },

      TWISTED,

      {
        words: /\b(leggy|lanky|spindly|stretch\w*|tall and thin|long and thin|gaps?|bare stems?)\b/,
        ask: "Why are my plants so leggy?",
        problem: "leggy-plants-low-light",
      },
    ],
  },
  {
    id: "plants-eaten",
    group: "plants",
    gloss: "Fish or snails eat, bite or dig up the plants.",
    ask: "Why are my plants being eaten?",
    problem: "plants-eaten-by-animals",
  },
  {
    id: "fertiliser",
    group: "plants",
    gloss: "Do plants need fertiliser or root tabs, which one, is liquid carbon any good.",
    ask: "Do my plants need fertiliser?",
    basic: "fertiliser",
    variants: [
      { words: /\biron\b/, ask: "Do my plants need more iron?", basic: "ironHelps" },

      { words: /\bliquid\b(?! carbon)/, ask: "Is liquid fertiliser enough?", basic: "liquidFert" },
      { words: /\b(liquid carbon|carbon)\b/, ask: "Is liquid carbon safe?", basic: "liquidCarbon" },
    ],
  },
  {
    id: "fertiliser-dose",
    group: "plants",
    gloss: "How much fertiliser, how often and on which day.",
    ask: "How much fertiliser do I use?",
    basic: "fertiliserDose",
    variants: [
      {
        words: /\b(before|after|day)\b.*\bwater change|\bwater change\b.*\b(before|after)\b/,
        ask: "Do I fertilise after the water change?",
        basic: "fertDay",
      },
    ],
  },
  {
    id: "fertiliser-safe",
    group: "plants",
    gloss: "Does fertiliser hurt fish or shrimp.",
    ask: "Is fertiliser safe for fish?",
    basic: "fertiliserSafe",
  },
  {
    id: "plant-soil",
    group: "plants",
    gloss:
      "Do plants need special soil, can they grow in plain sand or gravel, is garden soil fine.",
    ask: "Do plants need special soil?",
    basic: "specialSoil",
    variants: [
      {
        words: /\b(garden|potting|compost|outside|yard)\b/,
        ask: "Can I use garden soil?",
        basic: "gardenSoil",
      },
      { words: /\bgravel\b/, ask: "Can plants grow in gravel?", basic: "plantBed" },
    ],
  },
  {
    id: "plant-light",
    group: "plants",
    gloss: "Do plants need a strong or special light. How many hours is light-hours.",
    ask: "Do plants need a special light?",
    basic: "plantLight",
    variants: [{ words: /\bred\b/, ask: "How do I keep red plants red?", basic: "redPlants" }],
  },
  {
    id: "plants-clean-water",
    group: "plants",
    gloss: "Do plants clean the water or lower nitrate.",
    ask: "Do plants clean the water?",
    basic: "plantsNitrate",
  },
  {
    id: "plants-oxygen",
    group: "plants",
    gloss: "Do plants give oxygen, also at night.",
    ask: "Do plants give fish oxygen?",
    basic: "plantOxygen",
  },
  {
    id: "breathing",
    group: "life",
    gloss: "How fish breathe, whether they need air or oxygen, whether they can drown.",
    ask: "Can fish drown?",
    basic: "drowning",
  },
  {
    id: "pearling",
    group: "plants",
    gloss: "Bubbles on or from the leaves.",
    ask: "Why do my plants make bubbles?",
    basic: "pearling",
  },
  {
    id: "plant-quarantine",
    group: "plants",
    gloss: "Clean new plants, keep snails and pests out with them.",
    ask: "How do I clean new plants?",
    basic: "plantQuarantine",
  },
  {
    id: "floating-too-many",
    group: "plants",
    gloss: "Floating plants or duckweed cover everything.",
    ask: "How do I control floating plants?",
    basic: "floatingPlants",
    variants: [
      { words: /\bduckweed\b/, ask: "How do I get rid of duckweed?", problem: "duckweed-takeover" },
    ],
  },
  {
    id: "algae",
    group: "plants",
    gloss:
      "Algae in general: why so much, how to be rid of it, is it bad. With a clear look it is green-film, brown-film, black-tufts, hair-algae or slime-sheets.",
    ask: "How do I get rid of algae?",
  },
  {
    id: "green-film",
    group: "plants",
    gloss: "Green dust, film or hard green dots on the glass or stones.",
    ask: "What is the green on my glass?",
    problem: "green-dust-algae",
    variants: [
      {
        words: /\b(spots?|dots?|hard|scrap\w*|cant (rub|wipe|get))\b/,
        ask: "What are the green spots on the glass?",
        problem: "green-spot-algae",
      },
    ],
  },
  {
    id: "brown-film",
    group: "plants",
    gloss: "Brown dust or film on glass, sand or plants.",
    ask: "What is the brown film in my tank?",
    problem: "diatoms-brown-algae",
  },
  {
    id: "black-tufts",
    group: "plants",
    gloss: "Black or dark grey tufts, black beard algae.",
    ask: "What are the black tufts?",
    problem: "black-beard-algae",
  },
  {
    id: "hair-algae",
    group: "plants",
    gloss: "Long green threads or hair.",
    ask: "What are the long green threads?",
    problem: "hair-algae",
  },
  {
    id: "slime-sheets",
    group: "plants",
    gloss: "Blue-green slimy sheets, often with a smell.",
    ask: "What is the blue-green slime?",
    problem: "cyanobacteria",
  },
  {
    id: "wood-fuzz",
    group: "plants",
    gloss: "White fluff, slime or jelly on new wood.",
    ask: "What is the white fuzz on wood?",
    problem: "white-fuzz-on-wood",
  },
  {
    id: "clean-glass",
    group: "plants",
    gloss: "How to clean the glass, inside or outside, also white crust from hard water.",
    ask: "How do I clean the glass?",
    basic: "glassClean",
    variants: [
      {
        words: /\b(lime ?scale|scale|white|crust\w*|chalk\w*|calcium|hard water|deposits?)\b/,
        ask: "How do I remove limescale?",
        problem: "limescale-on-glass",
      },
    ],
  },

  {
    id: "plants-nitrate-low",
    group: "plants",
    gloss: "Is there enough nitrate in the water for the plants.",
    ask: "Is my nitrate too low for plants?",
    basic: "plantNitrate",
  },
  /* ---- gear: filter, heater, light, CO2, air, lid, substrate, rocks and wood, accidents */
  {
    id: "filter-size",
    group: "gear",
    gloss: "Which filter, which kind or size to get. The one that is there is filter-enough.",
    ask: "What size filter do I need?",
    variants: [
      {
        words: /\b(quiet\w*|silent\w*|nois\w*|loud\w*)\b/,
        ask: "Which filter is the quietest?",
        basic: "filterNoise",
      },
      {
        words:
          /\b(canister|external|outside|hang on back|hob|hangs? on|internal|inside|sponge)\b.*\b(or|vs|versus|better|worth)\b|\b(type|kind|sort) of filter\b/,
        ask: "Which type of filter is best?",
        basic: "filterTypes",
      },
    ],
  },
  {
    id: "filter-enough",
    group: "gear",
    gloss: "Is my filter strong enough, do I need a bigger or a second one.",
    ask: "Is my filter strong enough?",
    variants: [
      {
        words: /\b(two|2|second|another|both|extra)\b/,
        ask: "Can I run two filters?",
        as: "can i use two filters",
      },
    ],
  },
  {
    id: "filter-needed",
    group: "gear",
    gloss: "Can a tank go without a filter.",
    ask: "Do I need a filter?",
    basic: "filterNeeded",
  },
  {
    id: "filter-clean",
    group: "gear",
    gloss: "How and how often to clean the filter, is the tap fine for it.",
    ask: "How often should I clean the filter?",
    variants: [
      {
        words: /\b(same (day|time)|change day|water change)\b/,
        ask: "Do I clean the filter on change day?",
        basic: "filterSameDay",
      },
      {
        words: /\b(brown|gunk\w*|dirty|slim\w*|muck\w*)\b/,
        ask: "Why is my filter so dirty?",
        basic: "dirtyFilter",
      },
      {
        words: /\b(tap|sink|soap|hot water|dishwasher|washing machine)\b/,
        ask: "Can I rinse the filter under the tap?",
        basic: "filterTap",
      },
    ],
  },
  {
    id: "filter-media",
    group: "gear",
    gloss: "When to replace the sponge, cartridge or other media, is carbon needed.",
    ask: "When do I replace the filter sponge?",
    basic: "cartridge",
    variants: [
      {
        words: /\b(carbon|charcoal)\b/,
        ask: "Do I need carbon in the filter?",
        basic: "carbonNeeded",
      },
    ],
  },
  {
    id: "uv",
    group: "gear",
    gloss: "UV sterilisers and UV lamps.",
    ask: "Do I need a UV steriliser?",
    basic: "uv",
  },
  {
    id: "filter-night",
    group: "gear",
    gloss: "Turn the filter off at night or for some hours.",
    ask: "Can I turn the filter off at night?",
    variants: [
      {
        words: /\bhow (long|many hours)\b/,
        ask: "How long can a filter be off?",
        as: "how long can a filter be off",
      },
    ],
  },
  {
    id: "filter-noise",
    group: "gear",
    gloss: "The filter or pump is loud, rattles or gurgles.",
    ask: "Why is my filter so loud?",
    problem: "noisy-filter",
  },
  {
    id: "filter-weak",
    group: "gear",
    gloss: "The flow of the filter has become weak.",
    ask: "Why is my filter flow weak?",
    problem: "filter-weak-flow",
  },
  {
    id: "filter-stopped",
    group: "gear",
    gloss: "The filter has stopped or does not start again.",
    ask: "Why has my filter stopped?",
    problem: "filter-stopped",
  },
  {
    id: "flow-too-strong",
    group: "gear",
    gloss: "The current is too strong and pushes the fish around.",
    ask: "How do I make the flow gentler?",
    basic: "strongFlow",
    variants: [
      {
        words: /\bsponge\b(?!.*\b(over|on the|jet|outlet)\b)/,
        ask: "Is a sponge filter too strong?",
        basic: "spongeGentle",
      },
    ],
  },
  {
    id: "filter-place",
    group: "gear",
    gloss: "Where the filter goes and where its outlet points.",
    ask: "Where should the filter outlet point?",
    basic: "filterPlace",
  },
  {
    id: "filter-shrimp",
    group: "gear",
    gloss: "Small animals get sucked into the filter: how to keep shrimp and fry out.",
    ask: "How do I keep shrimp out of the filter?",
    basic: "intakeGuard",
  },
  {
    id: "heater-needed",
    group: "gear",
    gloss: "Does this tank or animal need a heater.",
    ask: "Do {animal} need a heater?",
    askAll: "Do I need a heater?",
  },
  {
    id: "heater-size",
    group: "gear",
    gloss: "How many watts, which heater to buy.",
    ask: "What size heater do I need?",
    variants: [
      {
        words: /\b(two|2|second|spare)\b/,
        ask: "Are two heaters better than one?",
        basic: "heaterFault",
      },
    ],
  },
  {
    id: "heater-on",
    group: "gear",
    gloss:
      "Leave the heater on all the time, off at night or in summer, unplug it for a water change.",
    ask: "Can I leave the heater on?",
    basic: "heaterOn",
    variants: [
      {
        words: /\b(water change|changing|clean\w*|hands?|unplug\w*)\b/,
        ask: "Do I unplug the heater for water changes?",
        basic: "unplugChange",
      },
    ],
  },
  {
    id: "heater-place",
    group: "gear",
    gloss: "Where the heater goes, may it touch the sand or lie flat.",
    ask: "Where should the heater go?",
    basic: "heaterPlace",
    variants: [
      {
        words: /\b(touch\w*|sand|gravel|substrate|bury|buried)\b/,
        ask: "Can the heater touch the substrate?",
        basic: "heaterTouch",
      },
    ],
  },
  {
    id: "heater-check",
    group: "gear",
    gloss:
      "Does the heater work right, what does its light mean, do I need a thermometer, when to replace an old one.",
    ask: "How do I check my heater works?",
    basic: "heaterCheck",
    variants: [
      {
        words: /\b(explod\w*|burst|smash\w*|shatter\w*|crack\w*)\b/,
        ask: "What do I do with a broken heater?",
        problem: "electric-shock-from-tank",
      },
      {
        words: /\b(what (happens )?if|when it|in case)\b/,
        ask: "What if my heater breaks?",
        basic: "heaterFault",
      },
      { words: /\blights?\b/, ask: "Why is my heater light always on?", basic: "heaterLight" },
      {
        words: /\b(replac\w*|last|old|age|years?)\b/,
        ask: "When should I replace my heater?",
        basic: "heaterAge",
      },
    ],
  },
  {
    id: "heater-too-hot",
    group: "gear",
    gloss: "The heater does not switch off and the water gets too hot.",
    ask: "Why does my heater not switch off?",
    problem: "heater-stuck-on",
    variants: [
      {
        words:
          /^(?!.*\b(hot|warm\w*|too high|stuck on|always on)\b).*\b(broke\w*|stopped|died|dead|cold\w*|1\d|2[0-2])\b/,
        ask: "My heater stopped heating. What now?",
        problem: "heater-not-heating",
      },
      {
        words: /\b(explod\w*|burst|smash\w*|shatter\w*|crack\w*)\b/,
        ask: "My heater has cracked. What now?",
        problem: "electric-shock-from-tank",
      },
    ],
  },
  {
    id: "light-hours",
    group: "gear",
    gloss: "How many hours a day the light is on, and at what time.",
    ask: "How long should the light be on?",
    variants: [
      {
        words: /\b(what time|timer|which hours|when)\b/,
        ask: "When should the light go on?",
        basic: "lightTime",
      },
    ],
  },
  {
    id: "light-night",
    group: "gear",
    gloss: "Light on at night, do fish need the dark.",
    ask: "Can I leave the light on all night?",
  },
  {
    id: "light-enough",
    group: "gear",
    gloss: "Is my light strong enough or too strong.",
    ask: "Is my light strong enough?",
    variants: [
      {
        words: /\b(dim\w*|percent|%|brightness|how bright)\b/,
        ask: "How bright should the light be?",
        basic: "lightStrength",
      },
      {
        words: /\btoo (strong|bright|much|intense|powerful)\b/,
        ask: "Is my light too strong?",
        basic: "lightTooStrong",
      },
    ],
  },
  {
    id: "light-needed",
    group: "gear",
    gloss: "Do fish need a light at all.",
    ask: "Do fish need a light?",
    basic: "fishLight",
  },
  {
    id: "sunlight",
    group: "gear",
    gloss: "The tank stands at a window or in the sun.",
    ask: "Can the tank stand in sunlight?",
    basic: "sunlight",
  },
  {
    id: "co2-needed",
    group: "gear",
    gloss: "Do the plants need CO2, is it worth it.",
    ask: "Do I need CO2?",
    variants: [
      {
        words:
          /\b(leave (it|that|the co2|co2) out|without|skip|dont (use|add|have)|go low tech|no co2)\b/,
        ask: "What happens without CO2?",
        basic: "noCo2",
      },
      { words: /\bworth\b/, ask: "Is CO2 worth it?", basic: "co2Worth" },
    ],
  },
  {
    id: "co2-amount",
    group: "gear",
    gloss:
      "How much CO2, how many bubbles, is it dangerous for fish, how to measure it, what the colour of the drop checker means.",
    ask: "How much CO2 is safe for fish?",
    variants: [
      { words: /\byellow\b/, ask: "Why is my drop checker yellow?", basic: "yellowChecker" },
      { words: /\bblue\b/, ask: "Why is my drop checker blue?", basic: "blueChecker" },
      { words: /\b(bubbles?|bps)\b/, ask: "How many CO2 bubbles do I need?", basic: "bubbleRate" },
      {
        words: /\b(measure|test|check\w*|know)\b/,
        ask: "How do I measure CO2?",
        basic: "measureCo2",
      },
    ],
  },
  {
    id: "co2-times",
    group: "gear",
    gloss: "When to switch CO2 on and off, may it run at night.",
    ask: "When should CO2 go on and off?",
    basic: "co2Time",
    variants: [
      {
        words: /\b(holiday|vacation|away|trip|travel\w*)\b/,
        ask: "Do I leave the CO2 on when I am away?",
        basic: "co2Away",
      },
    ],
  },
  {
    id: "air-pump",
    group: "gear",
    gloss: "Does the tank need an air pump, an air stone or a bubbler, day or night.",
    ask: "Do I need an air pump?",
    basic: "airPump",
  },
  {
    id: "lid",
    group: "gear",
    gloss:
      "Does the tank need a lid, can this animal jump or climb out. One that already did is jumped-out.",
    ask: "Do I need a lid?",
    variants: [
      {
        words: /\b(jump\w*|leap\w*|climb\w*|crawl\w*|escap\w*|get out|fly out)\b/,
        ask: "Can {animal} jump out?",
        as: "can {animal} jump out",
      },
    ],
  },
  {
    id: "substrate-which",
    group: "gear",
    gloss: "Sand, gravel or soil: which is best here.",
    ask: "Should I use sand or gravel?",
    variants: [
      {
        words: /\b(easier|easiest|clean\w*|dirt\w*|hoover|vacuum|less work)\b/,
        ask: "Which is easier to clean, sand or gravel?",
        basic: "bedEasier",
      },

      { words: /\bplants?\b/, ask: "Which substrate is best for plants?", basic: "plantGravel" },
    ],
  },
  {
    id: "substrate-depth",
    group: "gear",
    gloss: "How deep the bed is, and how many bags or kilos it takes.",
    ask: "How deep should the substrate be?",
  },
  {
    id: "substrate-needed",
    group: "gear",
    gloss: "Is a bare bottom without sand or gravel fine.",
    ask: "Can I leave the bottom bare?",
    basic: "bareBottom",
  },
  {
    id: "substrate-rinse",
    group: "gear",
    gloss: "Wash new sand or gravel before use.",
    ask: "Do I rinse gravel first?",
    basic: "rinseGravel",
    variants: [
      {
        words: /\b(aqua ?soil|soil|amazonia|stratum|tropica)\b/,
        ask: "Do I rinse aquasoil first?",
        basic: "soilRinse",
      },
    ],
  },
  {
    id: "substrate-clean",
    group: "gear",
    gloss: "Clean the gravel or sand in a running tank.",
    ask: "How do I clean the gravel?",
    basic: "vacuum",
    variants: [{ words: /\bsand\b/, ask: "How do I clean the sand?", basic: "sandClean" }],
  },
  {
    id: "substrate-swap",
    group: "gear",
    gloss: "Change the gravel or sand in a running tank, or put one on top of the other.",
    ask: "How do I change the substrate?",
    basic: "swapGravel",
    variants: [
      {
        words:
          /^(?=.*\b(aqua ?soil|soil|amazonia|stratum|tropica)\b).*\b(replac\w*|last|lasts|worn|wears?|old|expires?|exhausted|runs? out|years?|used up|good for|new soil)\b/,
        ask: "How long does aquasoil last?",
        basic: "soilAge",
      },

      {
        words: /\b(on top|over|cover)\b/,
        ask: "Can I put sand over gravel?",
        basic: "sandOnGravel",
      },
    ],
  },
  {
    id: "substrate-gas",
    group: "gear",
    gloss: "Black patches or bubbles in the sand, often with a smell.",
    ask: "Why are there bubbles in the sand?",
    problem: "black-substrate-gas",
  },
  {
    id: "material-safe",
    group: "gear",
    gloss:
      "Can a stone, wood, metal, toy or ornament go in the tank, does it change the water. Something found outdoors is found-outside.",
    ask: "Is {material} safe in my tank?",
    askAll: "Which decorations are safe?",
    asAll: "are ornaments safe",
  },
  {
    id: "found-outside",
    group: "gear",
    gloss: "Rocks, wood, sand or leaves collected outdoors.",
    ask: "Can I use rocks I found outside?",
    basic: "collected",
    variants: [
      {
        words: /\b(wood|branch\w*|sticks?|twigs?|roots?|logs?)\b/,
        ask: "Can I use wood I found outside?",
        as: "can i use wood from my garden",
      },
    ],
  },
  {
    id: "wood-floats",
    group: "gear",
    gloss: "Wood floats, how to prepare it, does it need soaking or boiling.",
    ask: "How do I stop wood floating?",
    basic: "floatingWood",
  },
  {
    id: "chemicals",
    group: "gear",
    gloss:
      "Soap, bleach or vinegar on the tank or things in it, paint, sprays or smoke in the room.",
    ask: "Can I clean the tank with soap?",
    basic: "soap",
    variants: [
      {
        words:
          /^(?!(can|could|should|do|does|is|are|will|would|may|how|what)\b)(?=.*\b(soap\w*|detergent|washing up liquid|dish ?soap|shampoo|bubble bath|hand ?wash)\b).*\b(put|poured|spill(ed|t)|dropped|tipped|got|fell|threw|knocked|squirted|in the (tank|water))\b/,
        ask: "Soap got into my tank. What now?",
        basic: "soapIn",
      },

      {
        words:
          /^(?!(can|could|should|do|does|is|are|will|would|may|how|what)\b).*\b(put|poured|spill(ed|t)|dropped|tipped|got|fell|threw|knocked|sprayed)\b.*\b(in|into|over|near|next to|on)\b/,
        ask: "Something spilled into my tank. What now?",
        problem: "household-chemical-poisoning",
      },
      { words: /\bvinegar\b/, ask: "Can I clean things with vinegar?", basic: "vinegar" },
      {
        words:
          /\b(paint\w*|spray\w*|smok\w*|vap\w*|fumes?|perfume|candles?|air ?freshener|insecticide|fly|varnish)\b/,
        ask: "Do paint and sprays harm fish?",
        basic: "fumes",
      },
    ],
  },
  {
    id: "leak",
    group: "gear",
    gloss: "The tank leaks, there is water on the floor or the stand is wet.",
    ask: "My tank is leaking. What now?",
    problem: "tank-leak",
  },
  {
    id: "scratched",
    group: "gear",
    gloss: "Scratches or a crack in the glass.",
    ask: "Is scratched or cracked glass safe?",
    basic: "scratched",
    variants: [
      { words: /\bcrack\w*\b/, ask: "My tank has a crack. What now?", problem: "tank-leak" },
    ],
  },
  {
    id: "power-cut",
    group: "gear",
    gloss: "The electricity is out: what to do, how long can fish and filter last.",
    ask: "What do I do in a power cut?",
    problem: "power-cut",
    variants: [
      { words: /\bfilter\b/, ask: "Does a filter survive a power cut?", basic: "filterAfterCut" },
      {
        words: /\b(was|were|back|came)\b/,
        ask: "The power is back. What now?",
        basic: "powerBack",
      },
    ],
  },
  {
    id: "electric-safety",
    group: "gear",
    gloss:
      "Is it safe to put a hand in, can the tank give a shock. Somebody who felt one is shock.",
    ask: "Is it safe to put my hands in?",
    basic: "hands",
    variants: [
      {
        words: /\b(dropped|fell|fallen|phone)\b/,
        ask: "Something fell into the tank. What now?",
        basic: "droppedIn",
      },
      {
        words: /\b(kids?|child(ren)?|toddlers?|bab(y|ies)|sons?|daughters?)\b/,
        ask: "Is the heater safe around children?",
        basic: "heaterChildren",
      },
      {
        words: /\b(electr\w*|shock\w*|plugs?|sockets?)\b/,
        ask: "Can a tank give an electric shock?",
        basic: "electricity",
      },
    ],
  },
  {
    id: "shock",
    group: "gear",
    gloss: "Somebody felt a shock or a tingle from the water.",
    ask: "The tank gave me a shock. What now?",
    problem: "electric-shock-from-tank",
  },

  /* ---- home: money, place, time, people, other pets and talk */
  {
    id: "cost-start",
    group: "home",
    gloss: "What a tank costs to buy and set up.",
    ask: "How much does it cost to set up?",
    variants: [
      {
        words:
          /^how much (is|are|does|for|do)\b(?!.*\b(set|start|begin|everything|all)\b).*\b(tanks?|aquariums?)\b/,
        ask: "How much is the tank alone?",
        basic: "tankPrice",
      },
    ],
  },
  {
    id: "cost-run",
    group: "home",
    gloss: "Electricity and costs per month or year.",
    ask: "What does my tank cost to run?",
    as: "how much does it cost to run my tank each month",
  },
  {
    id: "price-of",
    group: "home",
    gloss: "The price of a named animal.",
    ask: "How much do {animal} cost?",
    without: "cost-start",
  },
  {
    id: "save-money",
    group: "home",
    gloss: "How to save money, is a used tank fine.",
    ask: "How can I save money?",
    basic: "saveMoney",
  },
  {
    id: "shopping-list",
    group: "home",
    gloss: "Which equipment a tank needs, what to buy.",
    ask: "What equipment do I need?",
    basic: "kitList",
  },
  {
    id: "tank-volume",
    group: "home",
    gloss: "How many litres this tank holds, how big it is, its measurements.",
    ask: "How many litres does my tank hold?",
  },
  {
    id: "tank-weight",
    group: "home",
    gloss: "How heavy the full tank is, will the floor hold it. Furniture under it is stand.",
    ask: "How heavy is my tank when full?",
    as: "how much does my tank weigh",
    variants: [
      {
        words:
          /\b(upstairs|old (house|building|flat|floor)|joists?|rent\w*|first floor|second floor|attic|loft|wooden|timber|floorboards?)\b/,
        ask: "Will an upstairs floor hold my tank?",
        basic: "floorOld",
      },
    ],
  },
  {
    id: "stand",
    group: "home",
    gloss: "Can the tank stand on a desk, shelf, cupboard or other furniture.",
    ask: "Can the tank stand on furniture?",
    basic: "stand",
  },
  {
    id: "place",
    group: "home",
    gloss: "Where in the room or the home the tank goes. The sun is sunlight.",
    ask: "Where should I put the tank?",
    basic: "whereToPut",
    variants: [
      {
        words: /\b(loud|nois\w*|hum\w*|quiet|silent|sleep\w*|hear)\b/,
        ask: "Is a tank too loud for a bedroom?",
        basic: "bedroom",
      },
    ],
  },
  {
    id: "time-needed",
    group: "home",
    gloss: "How much time or work a tank takes.",
    ask: "How much work is a fish tank?",
    basic: "effort",
  },
  {
    id: "jobs",
    group: "home",
    gloss:
      "What to do today or this week, which jobs are due, what now, how to look after the tank.",
    ask: "What do I need to do this week?",
  },
  {
    id: "all-well",
    group: "home",
    gloss: "Is everything fine with my tank, check it, any problems. Only the water is water-ok.",
    ask: "Is everything all right with my tank?",
    as: "how is my tank",
    variants: [{ when: "cycling", as: "Is my water safe?" }],
  },
  {
    id: "holiday",
    group: "home",
    gloss: "Going away for days or weeks: food, a sitter, a feeder, food blocks.",
    ask: "What do I do when I go on holiday?",
    basic: "holiday",
    variants: [
      {
        words: /\b(co2|carbon dioxide|gas)\b/,
        ask: "Do I leave the CO2 on when I am away?",
        basic: "co2Away",
      },

      {
        words: /\b(blocks?|weekend feeders?)\b/,
        ask: "Are feeding blocks any good?",
        basic: "feedingBlocks",
      },
      {
        words: /\b(sitter|neighbou?rs?|friends?|mum|mom|dad|somebody|someone|family)\b/,
        ask: "What do I tell a fish sitter?",
        basic: "sitter",
      },
      {
        words: /\b(months?|(two|three|four|five|six|[2-9]) weeks|long)\b/,
        ask: "What do I do for a long trip?",
        basic: "longHoliday",
      },
    ],
  },
  {
    id: "moving",
    group: "home",
    gloss: "Move the tank to another room or house.",
    ask: "How do I move my tank?",
    basic: "moving",
    variants: [
      {
        words: /\b(full|with (the )?water|lift\w*|carry)\b/,
        ask: "Can I lift a full tank?",
        basic: "liftFull",
      },
    ],
  },
  {
    id: "cats",
    group: "home",
    gloss: "Cats, dogs and other pets near the tank.",
    ask: "Is my tank safe from the cat?",
    basic: "pets",
  },
  {
    id: "children",
    group: "home",
    gloss:
      "Is a tank right for a child, is it safe with small children. Which fish suits one is easy-fish.",
    ask: "Is a fish tank good for children?",
    basic: "children",
    variants: [
      {
        words: /\b(heaters?|plugs?|cables?|sockets?|electr\w*)\b/,
        ask: "Are plugs and cables safe around children?",
        basic: "heaterChildren",
      },
    ],
  },
  {
    id: "layout",
    group: "home",
    gloss:
      "How to arrange stones, wood and plants so that it looks good. Wild and overgrown is jungle-look.",
    ask: "How do I arrange stones, wood and plants?",
    basic: "layout",
    variants: [
      {
        words:
          /\b(kilos?|kg|pounds?|lbs?|how much|how many)\b.*\b(rocks?|stones?|hardscape|dragon|seiryu)\b/,
        ask: "How much rock do I need?",
        basic: "rockAmount",
      },
    ],
  },
  {
    id: "background",
    group: "home",
    gloss: "What to put behind the tank: black film, a picture, a moss wall, paint.",
    ask: "What should I put behind my tank?",
    basic: "background",
  },
  {
    id: "level",
    group: "home",
    gloss: "The tank stands crooked, or the water line is higher on one side.",
    ask: "How do I level my tank?",
    basic: "level",
  },
  {
    id: "my-tank",
    group: "home",
    gloss:
      "What is in my own tank: which animals, how many of them, which filter, how old it is. Litres are tank-volume.",
    ask: "What is in my tank?",
    reply: "mine",
  },
  {
    id: "compare",
    group: "home",
    gloss:
      "The difference between two named animals, or which of them is better. Sand or gravel is substrate-which.",
    ask: "How do {animal} and {other} compare?",
    as: "what is the difference between {animal} and {other}",
    without: "library",
  },
  {
    id: "word",
    group: "home",
    gloss: "What a word means: cycling, GH, bioload.",
    ask: "What does {term} mean?",
    intent: "define",
    without: "library",
  },
  {
    id: "legal",
    group: "home",
    gloss: "Is it legal to keep, buy or sell an animal or plant.",
    ask: "Is it legal to keep {animal}?",
    without: "library",
  },
  {
    id: "release",
    group: "home",
    gloss: "Let fish, snails or plants go in a river or a lake.",
    ask: "Can I release fish into a river?",
    basic: "release",
  },
  {
    id: "eat-them",
    group: "home",
    gloss: "People who want to eat a fish or shrimp from the tank.",
    ask: "Can I eat my aquarium fish?",
    basic: "eatingThem",
  },
  {
    id: "pond",
    group: "home",
    gloss: "Keep fish in a pond or outdoors.",
    ask: "Can my fish live in a pond?",
    basic: "outside",
  },
  {
    id: "healthy-shop",
    group: "home",
    gloss: "How to choose a healthy fish or a good shop.",
    ask: "How do I choose a healthy fish?",
    basic: "healthyFish",
    variants: [
      {
        words: /\b(dyed?|painted|injected|tattoo\w*|glo\w*|neon coloured)\b/,
        ask: "Should I buy dyed fish?",
        basic: "dyed",
      },
      {
        words:
          /\b(online|internet|website|web ?shop|by (post|mail)|deliver\w*|courier|ebay|posted)\b/,
        ask: "Can I buy fish online?",
        basic: "buyOnline",
      },
    ],
  },
  {
    id: "saltwater",
    group: "home",
    gloss: "Clownfish, corals and other animals from the sea.",
    ask: "Can I keep saltwater fish?",
    as: "can i keep a clownfish in saltwater",
  },
  {
    id: "app-how",
    group: "home",
    gloss:
      "How this app works: change the size of my tank, add my fish, enter a water test, plan another tank.",
    ask: "How do I change my tank here?",
    reply: "app",
  },
  {
    id: "help",
    group: "home",
    gloss: "Hello, who are you, are you a robot, what can you do.",
    ask: "What can you do?",
  },
  {
    id: "thanks",
    group: "home",
    gloss: "Thanks, okay, bye, praise.",
    ask: "Thank you",
    reply: "thanks",
  },
  {
    id: "off-topic",
    group: "home",
    gloss: "Nothing to do with aquariums: football, homework, the weather, other pets.",
    ask: "Can you help with something else?",
    reply: "offTopic",
  },
  {
    id: "library",
    group: "home",
    gloss:
      "About aquariums, but none of the meanings in these files: aquascaping styles, how animals hear or think. The library is searched.",
    ask: "Search the library",
  },
  {
    id: "clean-tank",
    group: "home",
    gloss:
      "How to clean the whole tank or a bowl, step by step. One part has its own meaning: clean-glass, substrate-clean, filter-clean.",
    ask: "How do I clean my tank?",
    basic: "cleanTank",
  },
];

const BY_ID: ReadonlyMap<string, Meaning> = new Map(MEANINGS.map((m) => [m.id, m]));
export const meaningOf = (id: string): Meaning | undefined => BY_ID.get(id);
