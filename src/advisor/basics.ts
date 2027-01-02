import { advisorCopy } from "../copy/advisor";
import type { AnswerVerdict } from "./types";

/**
 * Questions that beginners ask in words the library does not use. Each has a first sentence written for it, and the
 * part of the library that says more.
 */
export interface Basic {
  verdict?: AnswerVerdict;
  headline: string;
  from:
    | { article: string; section: string }
    | { problem: string; part?: "treatment" | "firstSteps" | "signs" }
    | { species: string; part: "care" | "compatibility" | "sexing" | "groupNote" };
  /** Animals are in danger, so the list in the section is what to do now. */
  urgent?: true;
  /** Something is probably wrong, so it should not wait until tomorrow. */
  soon?: true;
  /** Says that a sign is harmless, which holds only while the last test shows no ammonia or nitrite. */
  normal?: true;
  /** An animal in the tank may have eaten another. */
  hunted?: true;
  /** The section is a list of things to do in order. */
  listed?: true;
  /** About the animals in the tank today, so ammonia or nitrite in the last test comes first. */
  today?: true;
}

const say = advisorCopy.basics;

/** Each is found by its first sentence, which a meaning names by its key in the copy file. */
export const BASICS: readonly Basic[] = [
  {
    headline: say.forgotConditioner,
    from: { article: "chlorine-and-chloramine", section: "If you forgot" },
    urgent: true,
  },
  {
    verdict: "no",
    headline: say.filterTap,
    from: {
      article: "choosing-a-filter-and-flow",
      section: "Cleaning without losing the bacteria",
    },
    today: true,
  },
  {
    verdict: "no",
    headline: say.fishOut,
    from: { article: "water-change-sizing", section: "Doing it without upsetting the fish" },
    today: true,
  },
  {
    headline: say.skipCycle,
    from: { article: "choosing-your-first-tank", section: "The weeks before the first fish" },
  },
  {
    headline: say.whyCycleLong,
    from: { article: "nitrogen-cycle", section: "What the microbes need" },
  },
  {
    headline: say.lightCycle,
    from: { article: "photoperiod-and-timers", section: "Start short, then extend" },
  },
  {
    headline: say.moreAmmonia,
    from: { article: "fishless-cycling", section: "Steps 1 to 3: start the first stage" },
  },
  {
    headline: say.nitrateHarm,
    from: { article: "nitrate-targets", section: "How harmful is it?" },
  },
  {
    headline: say.filterNoise,
    from: { article: "choosing-a-filter-and-flow", section: "Which type suits you" },
  },
  {
    verdict: "yes",
    headline: say.plantsNitrate,
    from: { article: "nitrate-targets", section: "Lowering it" },
    today: true,
  },
  {
    verdict: "maybe",
    headline: say.twoChanges,
    from: { article: "water-change-sizing", section: "When to go bigger or smaller" },
    today: true,
  },
  {
    headline: say.poop,
    from: { article: "feeding-amounts-and-schedules", section: "The cost of overfeeding" },
  },
  {
    headline: say.shrimpPlants,
    from: { article: "shrimp-keeping", section: "Setting up" },
  },
  {
    verdict: "yes",
    headline: say.filterAndChange,
    from: { article: "weekly-and-monthly-maintenance", section: "How much water, and why" },
    today: true,
  },
  {
    headline: say.whyChange,
    from: { article: "weekly-and-monthly-maintenance", section: "How much water, and why" },
  },
  {
    headline: say.conditionerPick,
    from: { article: "chlorine-and-chloramine", section: "Chlorine or chloramine?" },
  },
  {
    verdict: "yes",
    headline: say.conditioner,
    from: { article: "chlorine-and-chloramine", section: "Why it matters" },
  },
  {
    verdict: "maybe",
    headline: say.liquidCarbon,
    from: { problem: "liquid-carbon-plant-melt" },
  },
  {
    verdict: "yes",
    headline: say.lightTime,
    from: { article: "photoperiod-and-timers", section: "Use a timer and keep it regular" },
  },
  {
    headline: say.standingWater,
    from: { article: "chlorine-and-chloramine", section: "Chlorine or chloramine?" },
  },
  {
    verdict: "maybe",
    headline: say.conditionerExtra,
    from: { article: "chlorine-and-chloramine", section: "Using a conditioner properly" },
  },
  {
    headline: say.adultSize,
    from: {
      article: "choosing-tank-size",
      section: "Fish do not stop growing to suit the tank",
    },
  },
  {
    headline: say.conditionerDose,
    from: { article: "chlorine-and-chloramine", section: "Using a conditioner properly" },
  },
  {
    verdict: "maybe",
    headline: say.wellWater,
    from: { article: "chlorine-and-chloramine", section: "Why it matters" },
  },
  {
    verdict: "maybe",
    headline: say.pureWater,
    from: {
      article: "ro-water-and-remineralising",
      section: "Why you must add minerals back",
    },
  },
  {
    verdict: "maybe",
    headline: say.rainWater,
    from: {
      article: "ro-water-and-remineralising",
      section: "Why you must add minerals back",
    },
  },
  {
    headline: say.bottledWater,
    from: {
      article: "ro-water-and-remineralising",
      section: "Why you must add minerals back",
    },
  },
  {
    verdict: "maybe",
    headline: say.hotWater,
    from: {
      article: "weekly-and-monthly-maintenance",
      section: "Every week: the water change",
    },
  },
  {
    headline: say.topUp,
    from: { article: "topping-up-and-evaporation", section: "Which water to use" },
  },
  {
    verdict: "yes",
    headline: say.tapWater,
    from: { article: "chlorine-and-chloramine", section: "Why it matters" },
  },
  {
    verdict: "no",
    headline: say.allWater,
    from: {
      article: "weekly-and-monthly-maintenance",
      section: "How much water, and why",
    },
  },
  {
    verdict: "yes",
    headline: say.clearWater,
    from: {
      article: "weekly-and-monthly-maintenance",
      section: "How much water, and why",
    },
  },
  {
    headline: say.neglected,
    from: { article: "old-tank-syndrome", section: "Recovering safely" },
  },
  {
    headline: say.heaterCheck,
    from: { article: "heaters-and-wattage", section: "Checking and replacing" },
  },
  {
    verdict: "yes",
    headline: say.heaterOn,
    from: { article: "heaters-and-wattage", section: "Checking and replacing" },
  },
  {
    headline: say.whereToPut,
    from: { article: "choosing-your-first-tank", section: "Where to put it" },
  },
  {
    headline: say.tankSize,
    from: { article: "choosing-tank-size", section: "Why larger is easier" },
  },
  {
    headline: say.addAtOnce,
    from: { article: "stocking-order", section: "How much to add at once" },
  },
  {
    headline: say.stockingOrder,
    from: { article: "stocking-order", section: "Why order matters" },
  },
  {
    verdict: "maybe",
    headline: say.mixing,
    from: { article: "mixing-temperaments", section: "Five questions that decide it" },
  },
  {
    headline: say.fishLight,
    from: { article: "photoperiod-and-timers", section: "Nights, windows and blackouts" },
  },
  {
    headline: say.emptyShell,
    from: { article: "shrimp-keeping", section: "Water and moulting" },
  },
  {
    headline: say.snailEaters,
    from: { article: "aquarium-snails", section: "When there are too many" },
  },
  {
    headline: say.tooMany,
    from: { article: "rehoming-never-release", section: "Finding a new home" },
  },
  {
    headline: say.evaporation,
    from: {
      article: "topping-up-and-evaporation",
      section: "Cutting evaporation, and automatic top-up",
    },
  },
  {
    headline: say.zero,
    from: { article: "reading-test-results", section: "What each number is telling you" },
  },
  {
    headline: say.testKit,
    from: { article: "reading-test-results", section: "What each number is telling you" },
  },
  {
    headline: say.fallingPh,
    from: { article: "ph-and-stability", section: "Reading a pH problem" },
  },
  {
    headline: say.highPh,
    from: { article: "ph-and-stability", section: "Reading a pH problem" },
  },
  {
    headline: say.testOften,
    from: { article: "reading-test-results", section: "How often to test" },
  },
  {
    headline: say.testHow,
    from: { article: "reading-test-results", section: "Getting a true reading" },
  },
  {
    headline: say.routine,
    from: { article: "weekly-and-monthly-maintenance", section: "Every month" },
  },
  {
    verdict: "no",
    headline: say.siphonByMouth,
    from: { problem: "fish-tuberculosis" },
  },
  {
    headline: say.vacuum,
    from: {
      article: "weekly-and-monthly-maintenance",
      section: "Every week: the water change",
    },
  },
  {
    headline: say.filterNeeded,
    from: { article: "choosing-a-filter-and-flow", section: "What a filter has to do" },
  },
  {
    headline: say.newFishHide,
    normal: true,
    from: { article: "adding-new-fish", section: "The first two weeks" },
    today: true,
  },
  {
    verdict: "yes",
    headline: say.usedFilter,
    from: { article: "seeding-a-filter", section: "How to move it" },
  },
  {
    verdict: "no",
    headline: say.gardenSoil,
    from: { article: "dirted-tank", section: "Choosing and preparing the soil" },
  },
  {
    headline: say.dirtyFilter,
    from: {
      article: "choosing-a-filter-and-flow",
      section: "Cleaning without losing the bacteria",
    },
  },
  {
    headline: say.heaterChildren,
    from: {
      article: "electrical-safety-and-drip-loops",
      section: "Ground-fault protection comes first",
    },
  },
  {
    headline: say.droppedIn,
    from: { article: "electrical-safety-and-drip-loops", section: "Working in the tank" },
  },
  {
    headline: say.scratched,
    from: { problem: "tank-leak" },
  },
  {
    headline: say.waterHeight,
    from: {
      article: "topping-up-and-evaporation",
      section: "Cutting evaporation, and automatic top-up",
    },
  },
  {
    verdict: "maybe",
    headline: say.cleaners,
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
  },
  {
    verdict: "no",
    headline: say.eatingThem,
    from: { article: "rehoming-never-release", section: "Finding a new home" },
  },
  {
    headline: say.heaterFault,
    from: { article: "heaters-and-wattage", section: "Two heaters and a controller" },
  },
  {
    headline: say.floatingWood,
    from: { article: "hardscape-safety-tests", section: "Wood" },
  },
  {
    verdict: "maybe",
    headline: say.collected,
    from: { article: "hardscape-safety-tests", section: "Look, scratch and scrub" },
  },
  {
    headline: say.fumes,
    from: { problem: "household-chemical-poisoning" },
  },
  {
    verdict: "maybe",
    headline: say.vinegar,
    from: { problem: "limescale-on-glass" },
  },
  {
    verdict: "no",
    headline: say.soap,
    from: { problem: "household-chemical-poisoning" },
  },
  {
    headline: say.soreHand,
    from: { problem: "fish-tuberculosis" },
  },
  {
    headline: say.peopleIll,
    from: { problem: "fish-tuberculosis" },
  },
  {
    verdict: "maybe",
    headline: say.electricity,
    from: {
      article: "electrical-safety-and-drip-loops",
      section: "Ground-fault protection comes first",
    },
  },
  {
    headline: say.hands,
    from: { article: "electrical-safety-and-drip-loops", section: "Working in the tank" },
  },
  {
    verdict: "maybe",
    headline: say.medicineShrimp,
    from: { problem: "copper-poisoning" },
  },
  {
    verdict: "maybe",
    headline: say.children,
    from: { article: "floor-load-and-stand-levelling", section: "The stand" },
  },
  {
    headline: say.noise,
    from: { article: "stress-signs", section: "What stress does" },
  },
  {
    headline: say.euthanasia,
    from: { article: "fish-first-aid", section: "Vets, and when a fish cannot recover" },
  },
  {
    verdict: "no",
    headline: say.flush,
    from: { article: "rehoming-never-release", section: "When a fish dies" },
  },
  {
    verdict: "no",
    headline: say.release,
    from: { article: "rehoming-never-release", section: "Why release is never kind" },
  },
  {
    headline: say.snailsArrived,
    from: { article: "aquarium-snails", section: "When there are too many" },
  },
  {
    headline: say.plantQuarantine,
    from: { article: "quarantine-tank", section: "Plants, snails, shrimp and afterwards" },
  },
  {
    headline: say.plantPot,
    from: { article: "planting-day", section: "Preparing the plants" },
  },
  {
    verdict: "no",
    headline: say.dyed,
    from: { article: "buying-responsibly", section: "What to leave in the shop" },
  },
  {
    verdict: "yes",
    headline: say.bottledAmmonia,
    from: { article: "fishless-cycling", section: "What you need" },
  },
  {
    verdict: "maybe",
    headline: say.bottledBacteria,
    from: { article: "seeding-a-filter", section: "Bottled bacteria, soil and old water" },
    today: true,
  },
  {
    headline: say.plantsFirst,
    from: { article: "planting-day", section: "Filling and the first evening" },
  },
  {
    verdict: "no",
    headline: say.fishInCycle,
    from: { article: "fish-in-cycling", section: "When this applies" },
  },
  {
    headline: say.mouthbrooder,
    from: { article: "breeding-basics", section: "The main breeding styles" },
  },
  {
    headline: say.plantsForFish,
    from: { article: "reading-fish-behaviour", section: "Pacing the glass and constant hiding" },
  },
  {
    verdict: "no",
    headline: say.specialSoil,
    from: { article: "low-tech-planted-tank", section: "Setting it up" },
  },
  {
    headline: say.uv,
    from: { problem: "green-water", part: "treatment" },
  },
  {
    verdict: "maybe",
    headline: say.outside,
    from: { article: "goldfish-care", section: "Water and filtration" },
  },
  {
    verdict: "maybe",
    headline: say.bucket,
    from: { article: "moving-a-tank", section: "Plan the move around two things" },
    today: true,
  },
  {
    headline: say.smell,
    from: { article: "tannins-and-blackwater", section: "What the brown colour is" },
    today: true,
  },
  {
    headline: say.company,
    from: { article: "schooling-and-group-size", section: "What a group does for a fish" },
  },
  {
    verdict: "yes",
    headline: say.quarantine,
    from: { article: "quarantine-tank", section: "Why it is worth the trouble" },
  },
  {
    headline: say.stressed,
    from: { article: "stress-signs", section: "Signs, from subtle to serious" },
  },
  {
    verdict: "maybe",
    headline: say.saltForIch,
    from: { problem: "ich", part: "treatment" },
    today: true,
  },
  {
    verdict: "no",
    headline: say.salt,
    from: { article: "nitrite-and-chloride", section: "Using salt" },
    today: true,
  },
  {
    headline: say.heatWave,
    from: { article: "temperature-oxygen-and-gas-exchange", section: "Heat waves" },
  },
  {
    headline: say.sunlight,
    from: { article: "photoperiod-and-timers", section: "Nights, windows and blackouts" },
  },
  {
    headline: say.tankPrice,
    from: { article: "what-a-tank-really-costs", section: "A simple 75 litre tank" },
  },
  {
    headline: say.deadFish,
    from: { article: "rehoming-never-release", section: "When a fish dies" },
    today: true,
  },
  {
    headline: say.replaceDead,
    from: { article: "rehoming-never-release", section: "When a fish dies" },
  },
  {
    headline: say.sitter,
    from: { article: "holiday-care", section: "Briefing a sitter" },
  },
  {
    headline: say.feedingBlocks,
    from: { article: "holiday-care", section: "Feeders and feeding blocks" },
  },
  {
    headline: say.fasting,
    from: { article: "holiday-care", section: "How long is safe" },
  },
  {
    headline: say.longHoliday,
    from: { article: "holiday-care", section: "Lights, heat and longer trips" },
  },
  {
    headline: say.holiday,
    from: { article: "holiday-care", section: "Lights, heat and longer trips" },
  },
  {
    headline: say.moving,
    from: { article: "moving-a-tank", section: "Plan the move around two things" },
  },
  {
    headline: say.newArrivals,
    from: {
      article: "acclimation-methods",
      section: "Float and mix: the default for local fish",
    },
  },
  {
    headline: say.stopBreeding,
    from: { article: "breeding-basics", section: "Before you start" },
  },
  {
    headline: say.broods,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
  },
  {
    headline: say.birth,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
  },
  {
    headline: say.pregnant,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
  },
  {
    headline: say.raisingFry,
    from: { article: "breeding-basics", section: "Raising fry" },
  },
  {
    headline: say.newborn,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
  },
  {
    headline: say.eggs,
    from: { article: "breeding-basics", section: "The main breeding styles" },
  },
  {
    headline: say.feedGrazers,
    from: { article: "shrimp-keeping", section: "Feeding and breeding" },
  },
  {
    verdict: "yes",
    headline: say.vegetables,
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
  },
  {
    verdict: "no",
    headline: say.humanFood,
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
  },
  {
    headline: say.smallTank,
    from: { article: "nano-tanks", section: "What suits which size" },
  },
  {
    headline: say.flaring,
    from: { article: "betta-care", section: "Signs that something is wrong" },
  },
  {
    headline: say.bubbleNest,
    from: { article: "betta-care", section: "Signs that something is wrong" },
  },
  {
    headline: say.asleep,
    from: { article: "reading-fish-behaviour", section: "Odd behaviour that is normal" },
    today: true,
  },
  {
    verdict: "yes",
    headline: say.sleep,
    normal: true,
    from: { article: "reading-fish-behaviour", section: "Odd behaviour that is normal" },
  },
  {
    verdict: "maybe",
    headline: say.airPump,
    from: {
      article: "temperature-oxygen-and-gas-exchange",
      section: "How gas gets in and out",
    },
  },
  {
    headline: say.floatingPlants,
    from: {
      article: "temperature-oxygen-and-gas-exchange",
      section: "How gas gets in and out",
    },
  },
  {
    verdict: "yes",
    headline: say.drowning,
    from: { problem: "low-oxygen" },
  },
  {
    verdict: "yes",
    headline: say.plantOxygen,
    from: {
      article: "temperature-oxygen-and-gas-exchange",
      section: "Plants, carbon dioxide and the early morning low",
    },
  },
  {
    verdict: "yes",
    headline: say.fertiliserSafe,
    from: {
      article: "fertilising-and-estimative-index",
      section: "Leaner dosing for everyone else",
    },
  },
  {
    headline: say.fertiliserDose,
    from: {
      article: "fertilising-and-estimative-index",
      section: "Leaner dosing for everyone else",
    },
  },
  {
    verdict: "maybe",
    headline: say.fertiliser,
    from: {
      article: "fertilising-and-estimative-index",
      section: "Leaner dosing for everyone else",
    },
  },
  {
    headline: say.loosePlants,
    from: { article: "planting-day", section: "How to plant each type" },
  },
  {
    headline: say.trimming,
    from: { article: "low-tech-planted-tank", section: "Weekly care" },
  },
  {
    headline: say.corydorasAir,
    normal: true,
    from: { article: "reading-fish-behaviour", section: "Changes worth checking today" },
    today: true,
  },
  {
    headline: say.cycleDone,
    from: { article: "fishless-cycling", section: "Step 7: prove it, then stock" },
  },
  {
    headline: say.cycleDoneFish,
    from: { article: "fish-in-cycling", section: "Knowing when you are through" },
  },
  {
    verdict: "maybe",
    headline: say.fishFoodCycle,
    from: { article: "fishless-cycling", section: "What you need" },
  },
  {
    verdict: "yes",
    headline: say.testWhy,
    from: { article: "reading-test-results", section: "How often to test" },
  },
  {
    headline: say.pets,
    from: { article: "choosing-your-first-tank", section: "The kit that matters" },
  },
  {
    verdict: "yes",
    headline: say.rinseGravel,
    from: { problem: "substrate-dust-cloud" },
  },
  {
    headline: say.sameTemperature,
    from: { article: "water-change-sizing", section: "Doing it without upsetting the fish" },
  },
  {
    headline: say.tapProblem,
    from: { article: "nitrate-targets", section: "When the tap water is the problem" },
  },
  {
    headline: say.ammoniaHarm,
    from: { article: "ammonia-toxicity", section: "Two forms, one test" },
    today: true,
  },
  {
    headline: say.nitriteHarm,
    from: { article: "nitrite-and-chloride", section: "What nitrite does" },
    today: true,
  },
  {
    headline: say.lightStrength,
    from: { article: "lighting-and-par", section: "Setting a light without a meter" },
  },
  {
    headline: say.intakeGuard,
    from: { article: "shrimp-keeping", section: "Setting up" },
  },
  {
    headline: say.yellowChecker,
    from: {
      article: "co2-and-drop-checkers",
      section: "Fish safety and what to do in an overdose",
    },
    urgent: true,
  },
  {
    headline: say.blueChecker,
    from: { article: "co2-and-drop-checkers", section: "Reading a drop checker" },
  },
  {
    headline: say.measureCo2,
    from: { article: "co2-and-drop-checkers", section: "Reading a drop checker" },
  },
  {
    verdict: "maybe",
    headline: say.co2Worth,
    from: { article: "co2-and-drop-checkers", section: "Do you need it?" },
  },
  {
    headline: say.fertDay,
    from: { article: "low-tech-planted-tank", section: "Weekly care" },
  },
  {
    headline: say.redPlants,
    from: { article: "lighting-and-par", section: "How much each plant group needs" },
  },
  {
    verdict: "no",
    headline: say.changesNoRoom,
    from: {
      article: "choosing-tank-size",
      section: "How many fish: useful guides and their limits",
    },
  },
  {
    headline: say.shrimpBabies,
    from: { article: "shrimp-keeping", section: "Tank mates and common losses" },
  },
  {
    headline: say.bettaRest,
    verdict: "yes",
    from: { article: "reading-fish-behaviour", section: "Odd behaviour that is normal" },
    today: true,
  },
  {
    headline: say.shrimpEggs,
    from: { article: "shrimp-keeping", section: "Feeding and breeding" },
  },
  {
    headline: say.shrimpDying,
    from: { article: "shrimp-keeping", section: "Tank mates and common losses" },
    today: true,
  },
  {
    headline: say.eggLayers,
    from: { article: "breeding-basics", section: "The main breeding styles" },
  },
  {
    headline: say.coryAlgae,
    verdict: "no",
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
  },
  {
    headline: say.frozenDry,
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
  },
  {
    headline: say.begging,
    from: { article: "feeding-amounts-and-schedules", section: "Portion size" },
  },
  {
    headline: say.outgrown,
    from: { article: "rehoming-never-release", section: "Large fish are hard to place" },
  },
  {
    headline: say.missingFish,
    from: { article: "ammonia-toxicity", section: "Finding the cause" },
    today: true,
    hunted: true,
  },
  {
    headline: say.startHere,
    from: { article: "choosing-your-first-tank", section: "The weeks before the first fish" },
  },
  {
    headline: say.saveMoney,
    from: { article: "what-a-tank-really-costs", section: "Where to save and where not to" },
  },
  {
    headline: say.earlyNitrite,
    from: { article: "nitrogen-cycle", section: "What a new tank looks like on a test kit" },
  },
  {
    headline: say.stalledCycle,
    from: { article: "fishless-cycling", section: "If it stalls" },
  },
  {
    headline: say.cycleWarm,
    from: { article: "fishless-cycling", section: "What you need" },
  },
  {
    headline: say.bagTime,
    from: {
      article: "acclimation-methods",
      section: "Float and mix: the default for local fish",
    },
  },
  {
    verdict: "no",
    headline: say.bagWater,
    from: {
      article: "acclimation-methods",
      section: "Float and mix: the default for local fish",
    },
  },
  {
    headline: say.shrimpArrive,
    from: { article: "acclimation-methods", section: "Drip: for shrimp and delicate fish" },
  },
  {
    verdict: "no",
    headline: say.liftFull,
    from: { article: "moving-a-tank", section: "Moving day, taking it down" },
  },
  {
    headline: say.skipChange,
    from: { article: "water-change-sizing", section: "When to go bigger or smaller" },
    today: true,
  },
  {
    verdict: "yes",
    headline: say.unplugChange,
    from: { article: "water-change-sizing", section: "Doing it without upsetting the fish" },
  },
  {
    headline: say.woodPh,
    from: { article: "tannins-and-blackwater", section: "Colour is easy, chemistry is not" },
  },
  {
    headline: say.untilZero,
    from: { article: "fish-in-cycling", section: "The daily routine" },
  },
  {
    headline: say.ammoniaBinder,
    from: { article: "fish-in-cycling", section: "Extra protection" },
    today: true,
  },
  {
    headline: say.pearling,
    from: { article: "high-tech-planted-tank", section: "Fish, oxygen and pearling" },
  },
  {
    headline: say.heaterLight,
    from: { article: "heaters-and-wattage", section: "Checking and replacing" },
  },
  {
    headline: say.shrimpClimb,
    from: { article: "nano-tanks", section: "Equipment that fits" },
  },
  {
    headline: say.digging,
    from: { article: "african-cichlid-tanks", section: "Rockwork and layout" },
  },
  {
    headline: say.slowPlants,
    from: { article: "low-tech-planted-tank", section: "When things go wrong" },
  },
  {
    headline: say.plantDying,
    from: { article: "planting-day", section: "The first four weeks" },
  },
  {
    headline: say.rhizome,
    from: { article: "planting-day", section: "How to plant each type" },
  },
  {
    headline: say.mossThin,
    from: { article: "planting-day", section: "How to plant each type" },
  },
  {
    verdict: "yes",
    headline: say.deadLeaves,
    from: { article: "planting-day", section: "The first four weeks" },
  },
  {
    verdict: "yes",
    headline: say.plantBed,
    from: { article: "substrate-choices-and-depth", section: "The main types" },
  },
  {
    headline: say.glassClean,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
  },
  {
    headline: say.overfeeding,
    from: { article: "feeding-amounts-and-schedules", section: "Portion size" },
  },
  {
    headline: say.spilledFood,
    from: { article: "feeding-amounts-and-schedules", section: "The cost of overfeeding" },
  },
  {
    headline: say.feedTime,
    from: { article: "feeding-amounts-and-schedules", section: "Schedules for different fish" },
  },
  {
    headline: say.foodAge,
    from: { article: "feeding-amounts-and-schedules", section: "Storing food" },
  },
  {
    verdict: "yes",
    headline: say.skipFeeding,
    from: { article: "feeding-amounts-and-schedules", section: "Schedules for different fish" },
  },
  {
    headline: say.heaterPlace,
    from: { article: "heaters-and-wattage", section: "Placement and safe handling" },
  },
  {
    verdict: "no",
    headline: say.heaterTouch,
    from: { article: "heaters-and-wattage", section: "Placement and safe handling" },
  },
  {
    headline: say.heaterAge,
    from: { article: "heaters-and-wattage", section: "Checking and replacing" },
  },
  {
    headline: say.filterPlace,
    from: { article: "choosing-a-filter-and-flow", section: "Placing the outlet" },
  },
  {
    headline: say.cartridge,
    from: {
      article: "choosing-a-filter-and-flow",
      section: "Cleaning without losing the bacteria",
    },
    today: true,
  },
  {
    headline: say.strongFlow,
    from: { article: "choosing-a-filter-and-flow", section: "Placing the outlet" },
  },
  {
    verdict: "no",
    headline: say.carbonNeeded,
    from: { article: "choosing-a-filter-and-flow", section: "What a filter has to do" },
  },
  {
    headline: say.swapGravel,
    from: { article: "substrate-choices-and-depth", section: "Gas pockets and safe cleaning" },
  },
  {
    verdict: "no",
    headline: say.sandOnGravel,
    from: { article: "substrate-choices-and-depth", section: "Gas pockets and safe cleaning" },
  },
  {
    verdict: "no",
    headline: say.bettaMate,
    from: { article: "betta-care", section: "Tank mates" },
  },
  {
    headline: say.snailPick,
    from: { article: "aquarium-snails", section: "Choosing a snail" },
  },
  {
    headline: say.smallEggs,
    from: { article: "breeding-basics", section: "Egg scatterers: a simple method" },
  },
  {
    headline: say.groupTopUp,
    from: { article: "schooling-and-group-size", section: "If your group is too small" },
  },
  {
    headline: say.shrimpWithFish,
    from: { article: "shrimp-keeping", section: "Tank mates and common losses" },
    hunted: true,
  },
  {
    headline: say.oneOfEach,
    from: { article: "stocking-order", section: "How much to add at once" },
  },
  {
    verdict: "yes",
    headline: say.shrimpLeaves,
    from: { article: "shrimp-keeping", section: "Setting up" },
  },
  {
    headline: say.kitList,
    from: { article: "choosing-your-first-tank", section: "The kit that matters" },
  },
  {
    verdict: "yes",
    headline: say.fakePlants,
    from: { article: "betta-care", section: "Space and furnishings" },
  },
  {
    headline: say.effort,
    from: {
      article: "choosing-your-first-tank",
      section: "Decide on the animals before the glass",
    },
  },
  {
    headline: say.dechlorinate,
    from: { article: "chlorine-and-chloramine", section: "Using a conditioner properly" },
  },
  {
    headline: say.plantGravel,
    from: { article: "substrate-choices-and-depth", section: "The main types" },
  },
  {
    verdict: "maybe",
    headline: say.liquidFert,
    from: {
      article: "fertilising-and-estimative-index",
      section: "Leaner dosing for everyone else",
    },
  },
  {
    verdict: "yes",
    headline: say.hose,
    from: { article: "chlorine-and-chloramine", section: "Using a conditioner properly" },
  },
  {
    headline: say.noSpareTank,
    from: { article: "quarantine-tank", section: "The set-up" },
  },
  {
    headline: say.boredBetta,
    from: { article: "betta-care", section: "Space and furnishings" },
  },
  {
    headline: say.deadShrimp,
    from: { article: "shrimp-keeping", section: "Water and moulting" },
  },
  {
    headline: say.bubbleRate,
    from: { article: "co2-and-drop-checkers", section: "Setting the rate step by step" },
  },
  {
    verdict: "maybe",
    headline: say.lightTooStrong,
    from: { article: "lighting-and-par", section: "Reading the plants" },
  },
  {
    verdict: "maybe",
    headline: say.kitWrong,
    from: { article: "reading-test-results", section: "Getting a true reading" },
    today: true,
  },
  {
    verdict: "maybe",
    headline: say.stripsOk,
    from: { article: "reading-test-results", section: "Getting a true reading" },
  },
  {
    headline: say.order,
    from: { article: "planting-day", section: "Filling and the first evening" },
  },
  {
    verdict: "no",
    headline: say.snailEggs,
    from: { article: "aquarium-snails", section: "Choosing a snail" },
  },
  {
    headline: say.plantLight,
    from: { article: "lighting-and-par", section: "Setting a light without a meter" },
  },
  {
    verdict: "maybe",
    headline: say.stand,
    from: { article: "floor-load-and-stand-levelling", section: "The stand" },
  },
  {
    verdict: "yes",
    headline: say.seedGravel,
    from: { article: "seeding-a-filter", section: "Bottled bacteria, soil and old water" },
  },
  {
    headline: say.paleMorning,
    from: { article: "reading-fish-behaviour", section: "Odd behaviour that is normal" },
  },
  {
    verdict: "maybe",
    headline: say.filterSameDay,
    from: { article: "weekly-and-monthly-maintenance", section: "Every month" },
    today: true,
  },
  {
    headline: say.finsRegrow,
    from: { article: "fish-first-aid", section: "Wounds, jumps and trapped fish" },
    today: true,
  },
  {
    headline: say.goldfishCompany,
    from: { article: "goldfish-care", section: "Plants, decor and company" },
  },
  {
    verdict: "no",
    headline: say.lakeSalt,
    from: { article: "hard-water-tanks", section: "Making soft water harder" },
  },
  {
    headline: say.shrimpChange,
    from: { article: "shrimp-keeping", section: "Water and moulting" },
  },
  {
    headline: say.co2Time,
    from: { article: "photoperiod-and-timers", section: "Use a timer and keep it regular" },
  },
  {
    headline: say.oldWater,
    from: { article: "seeding-a-filter", section: "Bottled bacteria, soil and old water" },
  },
  {
    headline: say.filterAfterCut,
    from: { article: "fish-first-aid", section: "Heat, cold and power cuts" },
    today: true,
  },
  {
    headline: say.lakePlants,
    from: { article: "african-cichlid-tanks", section: "Rockwork and layout" },
  },
  {
    headline: say.sandClean,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
  },
  {
    headline: say.cheapPlants,
    from: { article: "what-a-tank-really-costs", section: "Where to save and where not to" },
  },
  {
    headline: say.boredFish,
    from: { article: "reading-fish-behaviour", section: "Pacing the glass and constant hiding" },
  },
  {
    headline: say.changeHow,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
    listed: true,
    today: true,
  },
  {
    headline: say.saveIt,
    from: { article: "fish-first-aid", section: "The first ten minutes" },
    today: true,
  },
  {
    headline: say.isolateSick,
    from: { article: "quarantine-tank", section: "Why it is worth the trouble" },
    today: true,
  },
  {
    headline: say.catching,
    from: { article: "quarantine-tank", section: "Why it is worth the trouble" },
    today: true,
  },
  {
    headline: say.rightNitrate,
    from: { article: "nitrate-targets", section: "How harmful is it?" },
  },
  {
    headline: say.whichAmmonia,
    from: { article: "fishless-cycling", section: "What you need" },
  },
  {
    headline: say.plantHow,
    from: { article: "planting-day", section: "How to plant each type" },
    listed: true,
  },
  {
    verdict: "maybe",
    headline: say.bareBottom,
    from: { article: "betta-care", section: "Space and furnishings" },
  },
  {
    headline: say.healthyFish,
    from: { article: "buying-responsibly", section: "Judging the fish" },
  },
  {
    headline: say.buyOnline,
    from: { article: "buying-responsibly", section: "Online, clubs and private sellers" },
  },
  {
    headline: say.vet,
    from: { article: "fish-first-aid", section: "Vets, and when a fish cannot recover" },
    today: true,
  },
  {
    headline: say.medicineHow,
    from: { article: "quarantine-tank", section: "To medicate or only observe" },
    today: true,
  },
  {
    headline: say.catchFish,
    from: { article: "moving-a-tank", section: "Moving day, taking it down" },
  },
  {
    headline: say.freeFish,
    from: { article: "fish-first-aid", section: "Wounds, jumps and trapped fish" },
  },
  {
    headline: say.layout,
    from: { article: "composition-and-focal-points", section: "Three basic shapes" },
  },
  {
    headline: say.level,
    from: { article: "floor-load-and-stand-levelling", section: "Levelling step by step" },
    listed: true,
  },
  {
    headline: say.blackwater,
    from: { article: "tannins-and-blackwater", section: "How to add tannins" },
  },
  { headline: say.moreColour, from: { problem: "colour-loss" } },
  { headline: say.safePh, from: { article: "ph-and-stability", section: "What fish need" } },
  { headline: say.jungle, from: { article: "aquascaping-styles", section: "Jungle" } },
  { headline: say.background, from: { article: "aquarium-backgrounds", section: "Why bother" } },
  {
    headline: say.goldfishCramped,
    from: { article: "goldfish-care", section: "How much room" },
    verdict: "no",
  },
  {
    headline: say.crampedFriend,
    from: { article: "choosing-tank-size", section: "Fish do not stop growing to suit the tank" },
    verdict: "no",
  },
  {
    headline: say.plecoGoldfish,
    from: { article: "goldfish-care", section: "Plants, decor and company" },
    verdict: "no",
  },
  {
    headline: say.noPooEater,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
    verdict: "no",
  },
  {
    headline: say.moreNoRoom,
    from: { article: "mixing-temperaments", section: "When a fight starts" },
    verdict: "no",
  },
  {
    headline: say.moreSpreads,
    from: { article: "schooling-and-group-size", section: "What a group does for a fish" },
    verdict: "maybe",
  },
  {
    headline: say.shrimpFryFood,
    from: { article: "shrimp-keeping", section: "Feeding and breeding" },
  },
  {
    headline: say.mbunaFood,
    from: { article: "african-cichlid-tanks", section: "Filtration and feeding" },
    verdict: "no",
  },
  {
    headline: say.beefHeart,
    from: { article: "feeding-amounts-and-schedules", section: "What to feed" },
    verdict: "no",
  },
  { headline: say.bettaPair, from: { species: "betta", part: "groupNote" }, verdict: "no" },
  { headline: say.sorority, from: { species: "betta", part: "groupNote" }, verdict: "no" },
  {
    headline: say.pairs,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
    verdict: "maybe",
  },
  {
    headline: say.maleFish,
    from: { article: "mixing-temperaments", section: "When a fight starts" },
  },
  {
    headline: say.maleBettas,
    from: { article: "betta-care", section: "Tank mates" },
  },
  { headline: say.maleCichlids, from: { problem: "aggression-and-bullying" }, verdict: "yes" },
  { headline: say.maleGuppies, from: { article: "breeding-basics", section: "Before you start" } },
  {
    headline: say.sexRatio,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
  },
  {
    headline: say.cichlidRatio,
    from: { article: "african-cichlid-tanks", section: "Stocking to spread aggression" },
  },
  {
    headline: say.inbreeding,
    from: { article: "breeding-basics", section: "Before you start" },
    verdict: "yes",
  },
  {
    headline: say.crossbreed,
    from: { article: "schooling-and-group-size", section: "Do different species school together?" },
    verdict: "maybe",
  },
  { headline: say.beeCherry, from: { species: "red-crystal-shrimp", part: "care" }, verdict: "no" },
  {
    headline: say.guppyEndler,
    from: { species: "endlers-livebearer", part: "compatibility" },
    verdict: "yes",
  },
  {
    headline: say.shrimpColours,
    from: { species: "cherry-shrimp", part: "care" },
    verdict: "maybe",
  },
  { headline: say.raiseYoung, from: { article: "breeding-basics", section: "Raising fry" } },
  { headline: say.youngReturn, from: { article: "breeding-basics", section: "Raising fry" } },
  {
    headline: say.moveMother,
    from: { article: "breeding-basics", section: "The main breeding styles" },
    verdict: "maybe",
  },
  {
    headline: say.moveShrimp,
    from: { article: "shrimp-keeping", section: "Feeding and breeding" },
    verdict: "no",
  },
  {
    headline: say.moveLivebearer,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
    verdict: "maybe",
  },
  {
    headline: say.holding,
    from: { article: "breeding-basics", section: "The main breeding styles" },
  },
  {
    headline: say.holdingTime,
    from: { article: "breeding-basics", section: "The main breeding styles" },
  },
  {
    headline: say.holdFish,
    from: { article: "stress-signs", section: "What stress does" },
    verdict: "no",
  },
  {
    headline: say.holdAmphibian,
    from: {
      article: "axolotls-and-aquatic-frogs",
      section: "Axolotls: floor, flow, light and food",
    },
    verdict: "no",
  },
  { headline: say.pinkEggs, from: { species: "mystery-snail", part: "care" } },
  {
    headline: say.youngEaten,
    from: { article: "breeding-basics", section: "Livebearers: saving the young" },
    verdict: "yes",
  },
  {
    headline: say.shrimpNoYoung,
    from: { article: "shrimp-keeping", section: "Feeding and breeding" },
  },
  { headline: say.coryBreeding, from: { species: "pepper-corydoras", part: "care" } },
  {
    headline: say.firstSteps,
    from: { article: "fish-first-aid", section: "The first ten minutes" },
    today: true,
  },
  {
    headline: say.emergency,
    from: { article: "reading-fish-behaviour", section: "Changes worth checking today" },
  },
  {
    headline: say.watchFor,
    from: { article: "reading-fish-behaviour", section: "Changes worth checking today" },
  },
  {
    headline: say.treatAll,
    from: { article: "quarantine-tank", section: "To medicate or only observe" },
    verdict: "maybe",
  },
  {
    headline: say.othersSafe,
    from: { article: "fish-first-aid", section: "The first ten minutes" },
    today: true,
  },
  {
    headline: say.myFault,
    from: { article: "choosing-your-first-tank", section: "Common first-tank mistakes" },
  },
  {
    headline: say.faultToxic,
    from: { article: "fish-in-cycling", section: "The daily routine" },
    today: true,
  },
  {
    headline: say.hunter,
    from: { article: "mixing-temperaments", section: "Pairings that often fail" },
    hunted: true,
  },
  {
    headline: say.darkHiding,
    from: { article: "stress-signs", section: "Finding the cause in ten minutes" },
    soon: true,
    today: true,
  },
  { headline: say.breedingBumps, from: { species: "fantail-goldfish", part: "sexing" } },
  {
    headline: say.goldfishSpawning,
    from: { article: "mixing-temperaments", section: "When a fight starts" },
  },
  {
    headline: say.tailBiting,
    from: { article: "betta-care", section: "Signs that something is wrong" },
  },
  { headline: say.shimmy, from: { species: "molly", part: "care" }, soon: true, today: true },
  {
    headline: say.tds,
    from: { article: "tds-and-conductivity", section: "Sensible ranges and dealing with creep" },
  },
  {
    headline: say.tdsShrimp,
    from: { article: "tds-and-conductivity", section: "Sensible ranges and dealing with creep" },
  },
  {
    headline: say.tdsHard,
    from: { article: "tds-and-conductivity", section: "Sensible ranges and dealing with creep" },
  },
  { headline: say.phSpeed, from: { problem: "ph-crash", part: "treatment" } },
  {
    headline: say.tempSpeed,
    from: { article: "stress-signs", section: "Common causes and the fix" },
  },
  {
    headline: say.bicarbDose,
    from: { article: "gh-kh-and-buffering", section: "Raising and lowering them" },
  },
  {
    headline: say.changeToo,
    from: { article: "ammonia-toxicity", section: "What to do right now" },
    today: true,
  },
  {
    headline: say.roNeeded,
    from: { article: "ro-water-and-remineralising", section: "What RO is and who needs it" },
    verdict: "maybe",
  },
  {
    headline: say.tiredWater,
    from: { article: "nitrate-targets", section: "Lowering it" },
    today: true,
  },
  { headline: say.bloomCycling, from: { article: "fishless-cycling", section: "If it stalls" } },
  {
    headline: say.nitriteCycling,
    from: { article: "fishless-cycling", section: "Steps 4 to 6: get through the nitrite stage" },
  },
  {
    headline: say.feedEmpty,
    from: { article: "fishless-cycling", section: "Steps 1 to 3: start the first stage" },
    verdict: "yes",
  },
  {
    headline: say.stalledPh,
    from: { article: "fishless-cycling", section: "If it stalls" },
    verdict: "maybe",
  },
  {
    headline: say.plantNitrate,
    from: { problem: "nitrogen-deficiency", part: "treatment" },
    verdict: "maybe",
  },
  { headline: say.lowerLeaves, from: { problem: "leggy-plants-low-light", part: "treatment" } },
  {
    headline: say.carpetLifts,
    from: { article: "high-tech-planted-tank", section: "The weekly routine" },
  },
  {
    headline: say.ironHelps,
    from: { problem: "iron-deficiency", part: "treatment" },
    verdict: "maybe",
  },
  { headline: say.trimRosette, from: { article: "low-tech-planted-tank", section: "Weekly care" } },
  {
    headline: say.filterTypes,
    from: { article: "choosing-a-filter-and-flow", section: "Which type suits you" },
  },
  {
    headline: say.spongeGentle,
    from: { article: "betta-care", section: "Water, heat and flow" },
    verdict: "no",
  },
  { headline: say.noCo2, from: { article: "low-tech-planted-tank", section: "The idea" } },
  {
    headline: say.bedEasier,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
  },
  {
    headline: say.soilRinse,
    from: { article: "substrate-choices-and-depth", section: "Aquasoil: what to expect" },
    verdict: "maybe",
  },
  {
    headline: say.soilAge,
    from: { article: "substrate-choices-and-depth", section: "Aquasoil: what to expect" },
  },
  { headline: say.powerBack, from: { problem: "power-cut", part: "treatment" }, soon: true },
  {
    headline: say.soapIn,
    from: { problem: "household-chemical-poisoning", part: "treatment" },
    urgent: true,
  },
  {
    headline: say.co2Away,
    from: { article: "high-tech-planted-tank", section: "The weekly routine" },
  },
  {
    headline: say.bedroom,
    from: { article: "choosing-a-filter-and-flow", section: "Which type suits you" },
  },
  {
    headline: say.floorOld,
    from: { article: "floor-load-and-stand-levelling", section: "Where to put it" },
    verdict: "maybe",
  },
  {
    headline: say.rockAmount,
    from: { article: "composition-and-focal-points", section: "Empty space is part of the design" },
  },
  {
    headline: say.cleanTank,
    from: { article: "weekly-and-monthly-maintenance", section: "Every week: the water change" },
  },
];
