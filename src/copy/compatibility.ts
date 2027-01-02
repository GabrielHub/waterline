import { FILTER_READY, FILTER_READY_WITH_ANIMALS } from "./chemistry";
import { names } from "./names";
import { tankOf } from "./stocking";

/**
 * Everything the compatibility check can say. Names arrive as plain plurals in the middle of a sentence
 * ("neon tetras and guppies") and amounts arrive formatted in the reader's units.
 */
export interface IssueText {
  title: string;
  detail: string;
  fix?: string;
}

const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** From half a tank on, the water is bad enough to stop feeding altogether. */
const lessFood = (percent: number): string =>
  percent >= 50 ? "stop feeding for a day or two" : "feed less";

/** For animals that are in the tank already. */
const MOVE_OUT =
  "Move them to a larger tank, or ask a shop or a local club to take them. Never release them.";

/** In place of "choose others" for a mix that lives together already. */
const SEPARATE =
  "Separate them. Move one kind to another tank, or ask a shop or a local club to take it. Never release animals.";

export const compatibilityCopy = {
  separate: SEPARATE,
  speciesOnly: (p: { loners: string; others: string; hunts: boolean }): IssueText => ({
    title: `${cap(p.loners)} need a tank of their own`,
    detail: `Your tank also has ${p.others}. ${cap(p.loners)} ${p.hunts ? "attack or eat most tank mates" : "do poorly with company and lose out at feeding time"}.`,
    fix: `Leave out ${p.loners} or keep them in a separate tank.`,
  }),
  goldfish: (p: {
    goldfish: string;
    others: string;
    goldfishTemp: string;
    othersTemp: string;
    size: string;
    swallows: boolean;
    plecos: boolean;
  }): IssueText => ({
    title: `${cap(p.goldfish)} should not live with ${p.others}`,
    detail: `${cap(p.goldfish)} prefer ${p.goldfishTemp}. ${cap(p.others)} prefer ${p.othersTemp}. ${cap(p.goldfish)} reach ${p.size}. They foul the water quickly${p.swallows ? ", and they swallow fish small enough to fit in their mouths" : ""}.${p.plecos ? " Plecos may rasp at the slime on a goldfish’s sides." : ""}`,
    fix: `Keep ${p.goldfish} with other goldfish or cool-water species. Give ${p.others} a heated tank.`,
  }),
  cichlidOrigins: {
    lakes: "the African Rift Lakes",
    malawi: "Lake Malawi",
    tanganyika: "Lake Tanganyika",
    american: "the Americas",
    african: "African rivers",
    asian: "Asia",
  },
  cichlidMix: (p: {
    a: string;
    b: string;
    originA: string;
    originB: string;
    phA: string;
    phB: string;
  }): IssueText => ({
    title: `${cap(p.a)} do not mix well with ${p.b}`,
    detail: `${cap(p.a)} from ${p.originA} prefer ${p.phA}. ${cap(p.b)} from ${p.originB} prefer ${p.phB}. They misread each other’s warnings, so fights get worse.`,
    fix: `Choose one group and match the water to its needs.`,
  }),
  brackishMix: (p: { salty: string; fresh: string }): IssueText => ({
    title: `${cap(p.salty)} need saltier water than ${p.fresh}`,
    detail: `${cap(p.salty)} do best in brackish water (fresh water with marine salt added). ${cap(p.fresh)} need fresh water and cannot live long in brackish water.`,
    fix: `Keep ${p.salty} in a separate brackish tank.`,
  }),
  brackishAlone: (p: { salty: string }): IssueText => ({
    title: `${cap(p.salty)} do best in brackish water`,
    detail: `Fresh water alone shortens their lives. Brackish water is fresh water with marine salt added. Check the salt level with a hydrometer or refractometer.`,
    fix: `Use marine salt from the start or choose a freshwater species.`,
  }),
  overlap: {
    temperature: "a different temperature",
    ph: "a different pH",
    hardness: "a different water hardness",
    chemistry: "a different pH and water hardness",
  },
  overlapConflict: (p: {
    odd: string;
    rest: string;
    topic: string;
    ranges: string;
    keep: string | null;
    evenSplit: boolean;
    /** They are in the tank already. */
    living: boolean;
  }): IssueText => ({
    title: `${cap(p.odd)} need ${p.topic} from ${p.rest}`,
    detail: `${p.ranges} No single setting suits both groups.`,
    fix: p.evenSplit
      ? p.living
        ? SEPARATE
        : `Choose one group.`
      : `${p.living ? `Move ${p.odd} to another tank, or ask a shop or a local club to take them. Never release them` : `Leave out ${p.odd}`}${p.keep ? `. Everything else is comfortable at ${p.keep}` : ""}.`,
  }),
  overlapRange: (p: { animals: string; range: string }): string =>
    `${cap(p.animals)} need ${p.range}.`,
  narrowTemperature: (p: {
    low: string;
    high: string;
    range: string;
    heater: boolean;
  }): IssueText => ({
    title: `${cap(p.low)} and ${p.high} share a narrow temperature range`,
    detail: `Only ${p.range} suits all your animals. ${p.heater ? "A warm day or a change in heater output" : "A warm day or a cool night"} can take the water outside that range.`,
    fix: p.heater
      ? `Set the heater to keep the water at ${p.range}. Check the temperature with a separate thermometer.`
      : `Check the water with a thermometer on warm and cold days. If it leaves ${p.range}, add a heater or a fan.`,
  }),
  waterOff: {
    tooWarm: "too warm",
    tooCool: "too cool",
    tooAcidic: "too acidic",
    tooAlkaline: "too alkaline",
    tooSoft: "too soft",
    tooHard: "too hard",
    both: (a: string, b: string): string => `${a} and ${b}`,
  },
  waterMismatch: (p: {
    animals: string;
    problem: string;
    have: string;
    need: string;
    fix: string;
  }): IssueText => ({
    title: `The water is ${p.problem} for ${p.animals}`,
    detail: `Your water is ${p.have}. ${p.need}`,
    fix: p.fix,
  }),
  waterFixes: {
    setHeater: (range: string): string => `Set the heater to keep the water at ${range}.`,
    coolDown: (range: string): string =>
      `Turn the heater down first. Aim for ${range}. If the room is warm, use a fan or chiller.`,
    /** The same two for a tank without a heater. */
    addHeater: (range: string): string => `Add a heater and set it to keep the water at ${range}.`,
    coolRoom: (range: string): string =>
      `Aim for ${range}. If the room is warm, use a fan or chiller.`,
    chooseTemperature: "Choose animals that do well at the same temperature.",
    acidic:
      "Choose animals that suit your tap water or slowly raise carbonate hardness (KH) with crushed coral or a mineral additive. That raises pH too.",
    alkaline:
      "Choose animals that suit your tap water or mix in reverse osmosis water to lower carbonate hardness (KH) and pH slowly.",
    soft: "Choose animals that suit your tap water or slowly raise general hardness (GH) with a mineral additive made for it.",
    hard: "Choose animals that suit your tap water or mix in reverse osmosis water to lower general hardness (GH) slowly.",
    softAcidic:
      "Choose animals that suit your tap water or slowly raise hardness and pH with crushed coral.",
    hardAlkaline:
      "Choose animals that suit your tap water or mix in reverse osmosis water to lower hardness and pH slowly.",
    estimated: "These are estimates, so test your water before making changes.",
    /** One of the two values was measured. */
    partEstimated: {
      ph: "The pH is an estimate, so test it before making changes.",
      gh: "The hardness is an estimate, so test it before making changes.",
    },
  },
  plantWater: (p: { plants: string; details: string; have: string }): IssueText => ({
    title: `${cap(p.plants)} may struggle in your water`,
    detail: `Your water is ${p.have}. ${p.details}`,
    fix: `Growth may slow and leaves may break down. You can switch to plants that suit your water.`,
  }),
  plantNeed: (p: { plant: string; range: string }): string =>
    `${cap(p.plant)} will grow best at ${p.range}.`,
  tankSize: (p: {
    animals: string;
    needs: string;
    have: string;
    haveLength: string;
    /** "note" is so little short that the animals can live there. "warn" takes care, and "stop" is too small. */
    short: "stop" | "warn" | "note";
    /** More than one species is short of room. */
    several: boolean;
    /** They are in the tank already. */
    living: boolean;
  }): IssueText => ({
    title: `Your tank is ${{ stop: "too small", warn: "small", note: "a little small" }[p.short]} for ${p.animals}`,
    detail: `${p.needs} Yours is ${tankOf(p.have)}, ${p.haveLength} long.`,
    fix: {
      stop: p.living
        ? `${MOVE_OUT} Until then, test often and change water before waste builds up.`
        : `Choose a larger tank or smaller species.`,
      warn: `It can work with care. Keep ${p.several ? "only one of these groups" : "one small group"} and few other animals. Less water fouls sooner, so do not skip a water change.`,
      note: `It can work. Leave open space to swim and keep fewer other animals.`,
    }[p.short],
  }),
  tankNeed: (p: { animals: string; volume: string; length: string }): string =>
    `${cap(p.animals)} need a tank of at least ${p.volume} that is at least ${p.length} long.`,
  groupSize: (p: {
    animals: string;
    rows: string;
    nippers: boolean;
    additions: string | null;
    /** Why there is no way to add them: the tank is too small for even one such group, or other animals fill it. */
    noRoom: "tank" | "species" | "groups";
    /** The last tests show ammonia or nitrite. */
    unsafe: boolean;
    /** They are in the tank already. */
    living: boolean;
  }): IssueText => ({
    title: `${cap(p.animals)} need larger groups`,
    detail: `${p.rows} In small groups they may hide, become stressed or ${p.nippers ? "turn on their tank mates" : "pick on each other"}.`,
    fix: p.additions
      ? p.unsafe
        ? `Wait until ammonia and nitrite both read 0 ppm. Then add ${p.additions}.`
        : `Add ${p.additions}.`
      : {
          tank: p.living
            ? `This tank is too small for a group. ${MOVE_OUT}`
            : `This tank is too small for a group. Choose a larger tank or smaller species.`,
          species: `There is no room for a full group. Remove another species first.`,
          groups: `There is no room for full groups. Keep fewer species in larger groups.`,
        }[p.noRoom],
  }),
  groupRow: (p: { have: string; min: number }): string => `You have ${p.have} (minimum ${p.min}).`,
  bioload: (p: {
    percent: string;
    biggest: string;
    severe: boolean;
    /** They are in the tank already. "tested": the last test was bad, and another issue says what to do about it. */
    living: "here" | "tested" | null;
  }): IssueText => ({
    title: `Your tank is ${p.severe ? "severely overstocked" : "overstocked"} (estimated stocking level ${p.percent})`,
    detail: `Your tank can’t support all these animals at adult size. ${cap(p.biggest)} account for the largest share.`,
    fix: p.living
      ? `${p.living === "here" ? "Change some of the water today. " : ""}Add no more animals, and find a new home for some of them. Ask a shop or a local club. Never release them.`
      : `Keep fewer animals or choose smaller species. A stronger filter and more plants help a little.`,
  }),
  bioloadFull: (p: { percent: string }): IssueText => ({
    title: `Your tank is full (estimated stocking level ${p.percent})`,
    detail: `There is little margin for a missed water change or a filter failure.`,
    fix: `Do not add more animals. Keep up with your water changes.`,
  }),
  predation: (p: {
    hunters: string;
    prey: string;
    sizes: string;
    certain: boolean;
  }): IssueText => ({
    title: `${cap(p.hunters)} ${p.certain ? "will" : "may"} eat ${p.prey}`,
    detail: `${p.sizes} ${p.certain ? "Prey this size is swallowed whole, often at night." : "Adults take small fish when they get the chance, even after months of peace."}`,
    fix: `Choose tank mates too large to swallow or leave out ${p.hunters}.`,
  }),
  reaches: (p: { animals: string; size: string }): string => `${cap(p.animals)} reach ${p.size}.`,
  shrimpEaten: (p: { hunters: string; shrimp: string }): IssueText => ({
    title: `${cap(p.hunters)} eat ${p.shrimp}`,
    detail: `Shrimp are easy to catch while shedding their shells. A colony is unlikely to survive.`,
    fix: `Keep ${p.shrimp} separate from ${p.hunters}.`,
  }),
  shrimpRisk: (p: { hunters: string; shrimp: string }): IssueText => ({
    title: `${cap(p.hunters)} may eat young ${p.shrimp}`,
    detail: `Adult shrimp usually cope, but few of the young survive in the open.`,
    fix: `Add dense moss or a pile of small stones where young shrimp can hide.`,
  }),
  shrimpHunted: (p: { hunters: string; shrimp: string }): IssueText => ({
    title: `${cap(p.hunters)} may hunt adult ${p.shrimp} too`,
    detail: `Some leave them alone, but you can’t tell beforehand. Few of the young survive.`,
    fix: `Keep ${p.shrimp} without ${p.hunters}.`,
  }),
  snailsEaten: (p: { hunters: string; snails: string; certain: boolean }): IssueText => ({
    title: `${cap(p.hunters)} eat ${p.snails}`,
    detail: `These animals are natural prey for ${p.hunters}. They ${p.certain ? "will" : "may"} not survive in the same tank.`,
    fix: `Keep one or the other.`,
  }),
  snailRisk: (p: { hunters: string; snails: string; swallows: boolean }): IssueText => ({
    title: `${cap(p.hunters)} may ${p.swallows ? "eat" : "bite"} ${p.snails}`,
    detail: p.swallows
      ? `${cap(p.hunters)} hunt, and these snails are small enough to swallow.`
      : `Cichlids and goldfish often bite snails’ tentacles. Large ones can also eat small snails.`,
    fix: p.swallows
      ? `Keep one or the other.`
      : `Watch for snails that stay closed or lose their tentacles. Move them if you see this.`,
  }),
  crustaceansEaten: (p: { hunters: string; prey: string; certain: boolean }): IssueText => ({
    title: `${cap(p.hunters)} ${p.certain ? "eat" : "may eat"} ${p.prey}`,
    detail: p.certain
      ? `${cap(p.prey)} are small enough to be food, and cannot defend themselves while shedding their shells.`
      : `${cap(p.hunters)} eat crustaceans. ${cap(p.prey)} are easy to catch while shedding their shells.`,
    fix: `Keep ${p.prey} separate from ${p.hunters}.`,
  }),
  crayfish: (p: { crayfish: string; fish: string }): IssueText => ({
    title: `${cap(p.crayfish)} may catch ${p.fish}`,
    detail: `${cap(p.crayfish)} hunt at night. Fish resting near the bottom are easy to catch in their claws.`,
    fix: `Keep ${p.crayfish} on their own or only with fast fish that stay near the surface.`,
  }),
  nipping: (p: { nippers: string; victims: string; severe: boolean }): IssueText => ({
    title: `${cap(p.nippers)} nip the fins of ${p.victims}`,
    detail: `Long, trailing fins are an easy target. ${p.severe ? "Torn fins get infected, and the victim stops eating." : "Damage is usually ragged edges, which can still lead to infection."}`,
    fix: `Keep them separate. Larger groups of ${p.nippers} reduce fin nipping but do not stop it.`,
  }),
  nippingSlow: (p: { nippers: string; victims: string }): IssueText => ({
    title: `${cap(p.nippers)} may nip ${p.victims}`,
    detail: `${cap(p.victims)} swim too slowly to escape.`,
    fix: `Watch for torn fins or fish hiding. Be ready to separate them.`,
  }),
  /** `advice` is what the library says about the first animal. */
  ruledOut: (p: { a: string; b: string; advice: string }): IssueText => ({
    title: `${cap(p.a)} and ${p.b} are a poor match`,
    detail: p.advice,
    fix: `Keep them in separate tanks.`,
  }),
  labyrinthRivals: (p: { a: string; b: string; fight: boolean }): IssueText => ({
    title: `${cap(p.a)} ${p.fight ? "are likely to fight with" : "may chase"} ${p.b}`,
    detail: `Both groups breathe at the surface and defend the same space. ${cap(p.a)} see similar fish as rivals.`,
    fix: `Keep one group and choose tank mates that stay lower in the tank.`,
  }),
  mistakenRival: (p: { a: string; b: string }): IssueText => ({
    title: `${cap(p.a)} may attack ${p.b}`,
    detail: `Bright colours and flowing fins can make another fish look like a rival of the same species.`,
    fix: `Choose plainer tank mates with short fins.`,
  }),
  conspecific: (p: { have: string; animals: string; pairs: boolean }): IssueText => ({
    title: `${cap(p.animals)} fight their own kind`,
    detail: `That makes ${p.have} in one tank. They defend their territory against their own kind. In a tank, the animal that loses cannot escape.`,
    fix: p.pairs ? `Keep one fish or an established pair.` : `Keep only one.`,
  }),
  /** The same for fish of which one male can live with females. It stands for the rule about males as well. */
  oneMale: (p: { have: string; animals: string; extra: number }): IssueText => ({
    title: `Only one of your ${p.animals} should be male`,
    detail: `You have ${p.have}. Two males fight, and in a tank the one that loses cannot escape.`,
    fix: `Make sure that the other ${p.extra === 1 ? "one is" : `${p.extra} are`} female. If you cannot tell, keep only one fish.`,
  }),
  /** Four or more angelfish in a tank that is large enough for them. */
  sharedChase: (p: { have: string; animals: string }): IssueText => ({
    title: `${cap(p.animals)} may chase each other`,
    detail: `You have ${p.have}. In a group of four or more, no single fish takes all the chasing. A breeding pair still drives the others away.`,
    fix: `Be ready to move a fish that is always chased.`,
  }),
  /** Cichlids that live in pairs, in a tank with too little ground for so many. */
  pairRoom: (p: { have: string; animals: string; pairs: number }): IssueText => ({
    title: `Too many ${p.animals} for one tank`,
    detail: `You have ${p.have}. Each pair defends its own ground and drives others away. Your tank has room for about ${p.pairs === 1 ? "one pair" : `${p.pairs} pairs`}.`,
    fix: p.pairs === 1 ? `Keep one pair.` : `Keep ${p.pairs} pairs or fewer.`,
  }),
  maleRatio: (p: { animals: string; rows: string }): IssueText => ({
    title: `Limit the number of male ${p.animals}`,
    detail: `${p.rows} When there are too many males, they constantly chase females and each other.`,
    fix: `Ask the shop to identify the males and females before you buy.`,
  }),
  ratioRow: (p: { have: string; males: number }): string =>
    p.males === 0
      ? `Your ${p.have} should both be female.`
      : p.males === 1
        ? `Of your ${p.have}, only 1 should be male.`
        : `Of your ${p.have}, no more than ${p.males} should be male.`,
  territorial: (p: { animals: string; tight: boolean; length: string }): IssueText => ({
    title: `${cap(p.animals)} ${p.tight ? "will" : "may"} compete for territory`,
    detail: `They defend the same level of your tank${p.tight ? `, and a tank ${p.length} long does not hold enough separate territories` : ""}.`,
    fix: `Use wood, rocks or tall plants to block their view of each other, or keep only one species.`,
  }),
  bullying: (p: { bullies: string; victims: string; severe: boolean }): IssueText => ({
    title: `${cap(p.bullies)} will bully ${p.victims}`,
    detail: `${cap(p.bullies)} are aggressive, while ${p.victims} are peaceful${p.severe ? " and much smaller" : ""}. Constant chasing stops the peaceful fish from eating.`,
    fix: `Choose tank mates of similar size and temperament or leave out ${p.bullies}.`,
  }),
  malawiCompany: (p: { bullies: string; victims: string }): IssueText => ({
    title: `${cap(p.bullies)} will bully ${p.victims}`,
    detail: `Malawi cichlids chase and defend rocks all day. ${cap(p.victims)} cannot stand up to them and soon stop eating.`,
    fix: `Keep Malawi cichlids with others from the lake, or with rift lake catfish such as Synodontis.`,
  }),
  pushy: (p: { bullies: string; victims: string }): IssueText => ({
    title: `${cap(p.bullies)} may chase ${p.victims}`,
    detail: `${cap(p.bullies)} defend a territory, hardest of all when they breed. ${cap(p.victims)} cannot easily stay out of reach.`,
    fix: `Add hiding places. Check that each animal gets food.`,
  }),
  outfed: (p: { quick: string; slow: string }): IssueText => ({
    title: `${cap(p.quick)} may leave too little food for ${p.slow}`,
    detail: `${cap(p.slow)} eat slowly. ${cap(p.quick)} are fast and get to the food first.`,
    fix: `Feed at both ends of your tank and watch that ${p.slow} eat. Separate them if they grow thin.`,
  }),
  flowMix: (p: { still: string; strong: string }): IssueText => ({
    title: `${cap(p.still)} need a gentler current than ${p.strong}`,
    detail: `${cap(p.still)} tire in a strong current, while ${p.strong} depend on one.`,
    fix: `Aim the filter outlet along one side of your tank to keep the other side calm, or choose one group.`,
  }),
  flowWeak: (p: { animals: string; turnover: string }): IssueText => ({
    title: `The current is weak for ${p.animals}`,
    detail: `Your filter moves ${p.turnover}× your tank’s volume per hour. ${cap(p.animals)} come from fast-flowing water and do best at 8× your tank’s volume per hour or more.`,
    fix: `Use a larger filter or add a small circulation pump.`,
  }),
  flowStrong: (p: { animals: string; turnover: string }): IssueText => ({
    title: `The current is strong for ${p.animals}`,
    detail: `Your filter moves ${p.turnover}× your tank’s volume per hour. ${cap(p.animals)} come from still water.`,
    fix: `Fit a spray bar or aim the filter outlet at the glass. Leave a planted corner with no current.`,
  }),
  oxygen: (p: { animals: string; temp: string }): IssueText => ({
    title: `${cap(p.animals)} need more oxygen`,
    detail: `Warmer water holds less oxygen. Your water is ${p.temp} and there is little movement at the surface.`,
    fix: `Add an air stone or raise the filter outlet until the surface ripples.`,
  }),
  noFilter: (p: { percent: string }): IssueText => ({
    title: `Your tank has no filter`,
    detail: `Your estimated stocking level is ${p.percent}. Your tank relies on plants and surfaces alone to process waste.`,
    fix: `Add a sponge filter. It is quiet, inexpensive and safe for small fish and shrimp.`,
  }),
  noHeater: (p: { animals: string; minimum: string }): IssueText => ({
    title: `${cap(p.animals)} need a heater`,
    detail: `They need at least ${p.minimum}. Without a heater, the water cools as the room cools at night.`,
    fix: `Add a heater with a thermostat or choose cool-water species.`,
  }),
  cover: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} need places to hide`,
    detail: `Your tank has few hiding places among plants, wood or caves. Without cover, they stay pale, hide at the back and eat less.`,
    fix: `Add wood, caves or a dense group of plants.`,
  }),
  levels: {
    bottom: { name: "bottom", at: names.zonesNow.bottom },
    mid: { name: "middle", at: names.zonesNow.mid },
    top: { name: "top", at: names.zonesNow.top },
  },
  levelCrowding: (p: {
    percent: string;
    crowded: { name: string; at: string };
    empty: { name: string; at: string };
  }): IssueText => ({
    title: `Your fish use the ${p.crowded.name} of the tank most`,
    detail: `Based on adult size, about ${p.percent} of the space your fish use is ${p.crowded.at}. The ${p.empty.name} is almost empty.`,
    fix: `If you add another species, choose one that lives ${p.empty.at}.`,
  }),
  jumpers: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} can escape from an open tank`,
    detail: `Your tank has no lid. They can jump or climb out when startled.`,
    fix: `Fit a lid or mesh cover. Close any gaps around pipes and cables.`,
  }),
  medicine: (p: {
    animals: string;
    sensitive: string | null;
    copper: string | null;
  }): IssueText => ({
    title: `Check that medicines are suitable for ${p.animals}`,
    detail: [
      p.sensitive ? `${cap(p.sensitive)} react badly to a full dose of some medicines.` : "",
      p.copper ? `Copper kills ${p.copper}. Several common fish medicines contain copper.` : "",
    ]
      .filter(Boolean)
      .join(" "),
    fix: `Treat sick fish in a separate container when you can.`,
  }),
  hybrids: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} can interbreed`,
    detail: `These species are closely related. Their young will be hybrids. Do not sell them or give them away.`,
    fix: `Keep only one species or only one sex.`,
  }),
  legal: (p: { animals: string }): IssueText => ({
    title: `Check the rules for ${p.animals}`,
    detail: `Some regions restrict these animals because they spread in the wild when released.`,
    fix: `Check your local rules. Never release aquarium animals or plants.`,
  }),
  notRecommended: (p: { animals: string; why: string }): IssueText => ({
    title: `${cap(p.animals)} are unsuitable for most home tanks`,
    detail: p.why,
    fix: `Read the species pages before you decide. Look for a similar species that is easier to keep.`,
  }),
  spines: (p: { animals: string }): IssueText => ({
    title: `Move ${p.animals} in a container, not a net`,
    detail: `Spines on their fins or tails can sting painfully and get caught in a net.`,
    fix: `Guide them into a jug or tub underwater. Keep your hands clear.`,
  }),
  electric: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} produce electricity`,
    detail: `Some electric fish use electricity only to sense their surroundings. Others can give a dangerous shock.`,
    fix: `Read the species page before putting your hand in the tank.`,
  }),
  land: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} need dry land`,
    detail: `They leave the water to rest and can drown in a full tank.`,
    fix: `Lower the water level and give them dry land, or choose a species that lives entirely in water.`,
  }),
  notCycled: (p: { animals: string }): IssueText => ({
    title: `Your tank is not ready for animals yet`,
    detail: `It usually takes 4 to 8 weeks for enough bacteria to grow in your filter. Until then, ammonia and nitrite build up and can kill ${p.animals}.`,
    fix: `${FILTER_READY} If animals are already in the tank, never add ammonia. Test every day and change water when either shows.`,
  }),
  /** Still starting up, with animals already in the water. */
  notCycledInside: (): IssueText => ({
    title: `Your filter may not keep up with your animals yet`,
    detail: `Its bacteria usually take 4 to 8 weeks to grow. Until then, ammonia and nitrite can build up and harm your animals.`,
    fix: `Test every day, change water when either shows and feed lightly. Never add ammonia. ${FILTER_READY_WITH_ANIMALS} Until then, add no more animals.`,
  }),
  soilStart: {
    title: "Let the soil settle before adding animals",
    detail:
      "Fresh soil can release ammonia and lower oxygen. Test ammonia and nitrite daily. Allow at least two weeks and wait for new growth and repeated zero readings.",
    fix: "Then check that the plants and filter together can clear a fishless test dose in a day, twice running. Never dose ammonia with animals present.",
  },
  cyclePlan: (): IssueText => ({
    title: `Get the filter ready before adding animals`,
    detail: `The bacteria that break down waste in your filter usually take 4 to 8 weeks to build up. While the tank is empty of animals, feed them with a source of ammonia.`,
    fix: `${FILTER_READY} Never add ammonia to a tank with animals.`,
  }),
  toxins: (p: {
    reading: string;
    percent: number;
    volume: string;
    ammonia: boolean;
    nitrite: boolean;
    /** Less ammonia than a kit's first step, but toxic in water this warm and alkaline. */
    trace: boolean;
  }): IssueText => ({
    title: `Change ${p.percent}% of the water today, about ${p.volume}`,
    detail: `Your latest readings show ${p.reading}. ${p.trace ? "In warm, alkaline water like yours, even this little ammonia can harm animals." : "With animals in the tank, ammonia and nitrite should both read 0 ppm."}`,
    fix: !p.ammonia
      ? `Add an air stone and ${lessFood(p.percent)}. Conditioner makes tap water safe but does not remove nitrite, so test again tomorrow.`
      : `Use a conditioner that binds ammonia. ${cap(p.nitrite ? `add an air stone and ${lessFood(p.percent)}` : lessFood(p.percent))}. Test again tomorrow.`,
  }),
  /** Acidic water with a lot of ammonia: a large change would raise pH and turn the ammonia toxic. */
  toxinsTrapped: (p: { reading: string; step: string }): IssueText => ({
    title: `Bind the ammonia before you change any water`,
    detail: `Your latest readings show ${p.reading}, and your water is acidic. One large water change can raise pH and turn that ammonia toxic at once.`,
    fix: `Add a conditioner that binds ammonia. Then change ${p.step} of the water at a time, several times today. Add an air stone and test again tomorrow.`,
  }),
  /** Any other reading that needs attention before animals join. */
  readings: {
    title: (reading: string) => `Your last test showed ${reading}`,
    temp: (value: string) => value,
    ph: (value: string) => value,
    gh: (value: string) => `general hardness (GH) at ${value}`,
    kh: (value: string) => `carbonate hardness (KH) at ${value}`,
    nitrate: (ppm: number) => `nitrate at ${ppm} ppm`,
    need: (range: string) => `Your animals need ${range}.`,
    /** When they share no range. The range lies between what the two sides need. */
    needClash: (range: string) =>
      `No single value suits everything you keep. Aim for ${range} until you can separate them.`,
    nitrateAim: (ppm: number) => `Aim for ${ppm} ppm or less.`,
    khSpent: "With so little of it, pH can drop suddenly.",
    fix: (animals: boolean) =>
      `Put this right before you add ${animals ? "more" : "any"} animals. The water section in Plan shows how.`,
  },
  /** While the filter matures the tank may be empty of animals, or they may already be living in it. */
  toxinsCycling: (p: {
    reading: string;
    percent: number;
    volume: string;
    trapped: boolean;
    step: string;
  }): IssueText => ({
    title: `Do not add animals until ammonia and nitrite both read 0`,
    detail: `Your latest readings show ${p.reading}. In a tank with no animals, that is normal while the filter matures.`,
    fix: p.trapped
      ? `If animals are already in the tank, bind the ammonia with a conditioner first. Then change ${p.step} of the water at a time, several times today. Never add ammonia.`
      : `If animals are already in the tank, change ${p.percent}% of the water today, about ${p.volume}. Never add ammonia.`,
  }),
  toxinReading: (p: { name: "ammonia" | "nitrite"; ppm: string }): string =>
    `${p.name} at ${p.ppm} ppm`,
  plantsEaten: (p: {
    eaters: string;
    plants: string;
    certain: boolean;
    tough: string | null;
  }): IssueText => ({
    title: `${cap(p.eaters)} ${p.certain ? "will" : "may"} eat ${p.plants}`,
    detail: `${p.certain ? "Soft plants are food to them, and most are stripped within weeks." : "Soft new growth is the most likely to be nibbled."}`,
    fix: p.tough
      ? `Your ${p.tough} can stay. Replace the rest with equally tough plants.`
      : `Choose tough plants with leathery leaves. Tie them to wood or rock.`,
  }),
  plantsDug: (p: { diggers: string; plants: string }): IssueText => ({
    title: `${cap(p.diggers)} will uproot ${p.plants}`,
    detail: `They dig into the substrate, the material on the bottom of your tank, to find food or build nests.`,
    fix: `Protect the roots with stones, use pots or choose plants that grow on wood or rock.`,
  }),
  soilCap: (animals: string): IssueText => ({
    title: `${cap(animals)} can dig through the sand cap`,
    detail: "Exposed potting soil can release ammonia into the water.",
    fix: "Choose animals that leave the cap intact or use a plain sand bed for diggers.",
  }),
  soilPlants: {
    title: "Potting soil needs dense planting",
    detail: "Fresh soil releases nutrients faster than a few plants can use them.",
    fix: "Plant plenty of fast growers and rooted plants. Check ammonia and nitrite before adding animals.",
  },
  substrateSharp: (p: {
    animals: string;
    substrate: string;
    grain: string | null;
    harsh: boolean;
  }): IssueText => ({
    title: `${cap(p.substrate)} ${p.harsh ? "would be wrong" : "is not ideal"} for ${p.animals}`,
    detail: `${cap(p.animals)} probe the bottom with their mouths and whisker-like barbels${p.grain ? `, and these grains are ${p.grain}` : ""}. ${p.harsh ? "Sharp or coarse grains wear barbels down and let infection in." : "Smooth sand under 1 mm is kinder."}`,
    fix: `Use fine sand at least in an open patch at the front of your tank.`,
  }),
  substrateShallow: (p: { animals: string; depth: string; wanted: string }): IssueText => ({
    title: `${cap(p.animals)} need deeper sand`,
    detail: `They bury themselves in sand. The average depth in your tank is ${p.depth}.`,
    fix: `Give them about ${p.wanted} of fine sand in one area. Some need more, so read their care advice.`,
  }),
  soilHardWater: (p: { substrate: string; kh: string; months: string | null }): IssueText => ({
    title: `Hard water will wear out ${p.substrate} early`,
    detail: `Your carbonate hardness (KH) is ${p.kh}. This soil absorbs carbonate${p.months ? `, and it usually lasts about ${p.months} months` : ""}. In hard water it wears out much sooner. The pH swings after each water change.`,
    fix: `Use a bottom layer that leaves water chemistry unchanged and add fertiliser tablets for the roots, or mix in reverse osmosis water.`,
  }),
  soilHardFish: (p: { substrate: string; animals: string; softens: boolean }): IssueText => ({
    title: `${cap(p.substrate)} and ${p.animals} are a poor match`,
    detail: `This soil lowers pH${p.softens ? " and softens the water" : ""}. Your ${p.animals} need hard, alkaline water.`,
    fix: `Choose sand or gravel that leaves pH and hardness unchanged.`,
  }),
  woodHardFish: (p: { wood: string; animals: string }): IssueText => ({
    title: `${cap(p.wood)} and ${p.animals} are a poor match`,
    detail: `The wood releases tannins that stain the water and slowly lower pH. Your ${p.animals} need hard, alkaline water.`,
    fix: `Soak the wood until the water stays clear or use rock instead.`,
  }),
  rockSoftFish: (p: { rock: string; animals: string; neutral: string | null }): IssueText => ({
    title: `${cap(p.rock)} will make the water too hard for ${p.animals}`,
    detail: `As the rock slowly dissolves, it raises hardness and pH. Your ${p.animals} come from very soft water.`,
    fix: p.neutral
      ? `Choose rock that leaves pH and hardness unchanged, such as ${p.neutral}.`
      : `Use rock that does not fizz when you drip vinegar on it.`,
  }),
  woodEaters: (p: { animals: string }): IssueText => ({
    title: `${cap(p.animals)} need wood to chew`,
    detail: `Your tank has no wood for them to graze on. Chewing wood gives them fibre.`,
    fix: `Add a piece of driftwood.`,
  }),
} as const;

/** What the last tests say about the water, for pages that do not list the readings: src/domain/waterNow.ts. */
export const waterNowCopy = {
  toxin: (name: "ammonia" | "nitrite", ppm: string) => `${ppm} ppm ${name}`,
  nitrate: (ppm: string) => `${ppm} ppm nitrate`,
  headline: {
    unsafe: "Not safe right now.",
    off: "Your water needs attention.",
    untested: "Not tested lately.",
    notReady: "Not ready for animals yet.",
    safe: "Your water looks good.",
  },
  read: (readings: string) => `Your last test read ${readings}.`,
  /** The plan's steps answer this. */
  steps: "See what to do",
  test: "Log a water test",
  untested: (what: string) => `Test your water for ${what}.`,
  notReady: "Your filter needs 4 to 8 weeks first.",
  empty: "It holds no water yet.",
  /** One quiet line beside the name of the tank. */
  alert: (what: string, one: boolean) => `${what} ${one ? "is" : "are"} dangerous.`,
  names: { ammonia: "ammonia", nitrite: "nitrite", tempC: "the temperature" },
} as const;

/** Whether the animals in the plan can live together, and whether they can be bought yet: src/domain/toFix.ts. */
export const mixCopy = {
  fits: "This mix fits.",
  doNotBuy: "Do not buy animals yet. Your filter needs 4 to 8 weeks first.",
  addNoMore: "Add no more animals yet. Your filter is still adjusting to the ones you have.",
  /** Before the details of a caution that no longer counts. */
  watching: "You are watching this.",
  /** A button that leads to the list. */
  see: (n: number) => `See ${n} to fix`,
  /** Under a tank: "2 things to fix." */
  count: (n: number) =>
    n === 0 ? "Nothing to fix." : `${n} ${n === 1 ? "thing" : "things"} to fix.`,
} as const;

/** The answer about one animal in one tank: src/domain/answer.ts. */
export const answerCopy = {
  yes: (n: number) => `Yes. ${n === 1 ? "It suits" : "They suit"} your tank.`,
  yesBut: (n: number) => `Yes, but add ${n}.`,
  group: (animals: string, min: number) => `${animals} need a group of ${min} or more.`,
  addGroup: (n: number) => `Add ${n}.`,
  maybe: "Possible with care.",
  no: "No.",
  overfull: (animals: string, percent: number) =>
    `With ${animals}, your tank would be overstocked at ${percent}%.`,
  mostFit: (n: number) => `There is room for ${n}.`,
  /** A tank that is small for an animal has room for one group of it, whatever the stocking level says. */
  noMoreThan: (n: number) => `Keep no more than ${n}.`,
  notYet: "Not yet.",
  kept: "In your tank.",
  keptAdd: (n: number) => `In your tank. Add ${n} more.`,
  keepOne: "In your tank. Keep only one.",
  keepOneMale: "In your tank. Keep only one male.",
  /** What to wait for or do before any animal joins. */
  first: {
    toxic: "Your last test showed ammonia or nitrite.",
    reading: "Your last water test needs attention first.",
    cycling: "Your filter needs 4 to 8 weeks first.",
    untested: "Test for ammonia and nitrite first.",
  },
  /** The same after a reason that lasts. */
  either: {
    toxic: "Your water is not ready either.",
    reading: "Your water is not ready either.",
    cycling: "Your filter is not ready either.",
    untested: null,
  },
} as const;
