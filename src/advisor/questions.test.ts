import { beforeAll, describe, expect, it } from "vite-plus/test";
import { advisorCopy as say } from "../copy/advisor";
import { applyAction } from "./apply";
import { BASICS } from "./basics";
import { textsOf } from "./context";
import { communityTank, openDesk } from "./fixtures";
import type { Desk } from "./fixtures";
import type { Answer, Intent } from "./types";

/** `headline` is a sentence from the copy file, or the names and numbers that have to be in it. */
type Row = readonly [question: string, headline: RegExp | string, verdict?: Answer["verdict"]];

/** Questions the way people type them, by subject. Wording belongs to the copy file, so only its names are used here. */
const QUESTIONS: Record<Exclude<Intent, "why">, readonly Row[]> = {
  // What is said about them is in products.test.ts.
  product: [
    ["will an aquaclear 50 do", /AquaClear 50/],
    ["is ich-x safe with shrimp", /Ich-X can harm/, "no"],
    ["how much general cure do i need", say.products.dose],
    ["seachem purigen", /Purigen/],
    ["what about a fluval 507", say.products.unknown("Fluval")],
  ],
  add: [
    [
      "Can I add 6 cardinal tetras?",
      say.animals.yes(say.animals.more(6, "cardinal tetras"), false),
      "yes",
    ],
    ["can i add six more cories", /\b6\b.*Sterba's corydoras/, "yes"],
    ["Could I get a pair of angelfish?", /freshwater angelfish/i, "no"],
    ["i want a betta", /bettas.*pearl gouramis|pearl gouramis.*bettas/i, "no"],
    ["would a pleco fit", say.animals.yes("1 bristlenose pleco", true), "yes"],
    [
      "is there room for 10 ember tetras and 5 amano shrimp",
      say.animals.possibleFix(say.animals.fixLid),
      "maybe",
    ],
    ["Can I keep goldfish in this tank?", /goldfish/i, "no"],
    ["can i put an oscar in my tank", /oscars/, "no"],
    ["thinking of getting a few guppys", /./, "maybe"],
    ["can i add cardnal tertas", /cardinal tetras/, "yes"],
    ["red cherry shrimp", /cherry shrimp/i],
    [
      "can I have 24 cardinal tetras",
      say.animals.yes(say.animals.more(6, "cardinal tetras"), false),
      "yes",
    ],
    ["should i get discus", /discus/i, "no"],
    ["can i add a clown loach", /clown loaches/i, "no"],
    ["my child wants a goldfish", /goldfish/i, "no"],
    ["can i keep just 2 corydoras", say.animals.least("6 Sterba's corydoras"), "no"],
    [
      "is a 20 gallon tank enough for angelfish",
      /angelfish need a tank of at least|too small for freshwater angelfish/,
    ],
  ],
  "how-many": [
    ["How many neon tetras can I add?", /\d+ neon tetras/],
    ["how many more fish can I have", /\d+%/],
    ["what is the max number of corydoras", /\d+.*Sterba's corydoras/],
    ["how big a school of rummynose tetras can I keep", say.animals.least("10 rummy-nose tetras")],
    ["how many oscars can i keep", /oscars/, "no"],
  ],
  together: [
    ["Can angelfish live with neon tetras?", /angelfish.*neon tetras/i, "no"],
    ["are bettas and gouramis compatible", /bettas.*gouramis/i, "no"],
    [
      "will my cherry shrimp get along with pearl gouramis",
      say.animals.togetherYes("cherry shrimp", "pearl gouramis"),
      "yes",
    ],
    ["do tiger barbs nip bettas", /^tiger barbs.*bettas/i, "info"],
    ["will angelfish eat my cherry shrimp", /^freshwater angelfish.*cherry shrimp/i, "info"],
    ["can two male bettas live together", /keep only one/i],
    ["cardinal tetras with discus", /not in this tank.*discus/i, "no"],
    ["cardinal tetras with sterbais corydoras", /should get along/, "yes"],
    ["Will my goldfish eat the rice fish?", /^goldfish will eat/i, "info"],
    ["is my betta lonely", /isn’t lonely/],
    ["do tetras get lonely", /at least \d+/],
  ],
  suggest: [
    ["What fish can live with a betta?", /^For bettas, consider/],
    ["What can live with neon tetras?", /^For neon tetras, consider/],
    ["What can I add to the top of the tank?", /\b\d+ \w+/],
    ["What can I add at the bottom?", /\b\d+ \w+/],
    ["What can I add for under $20?", /\b\d+ \w+/],
    ["Can I add a snail to eat algae?", /snail/],
    ["What should I add next?", /\b\d+ \w+/],
    ["what fish would add some colour", /\b\d+ \w+/],
    ["which bottom dwellers would suit my tank", /\b\d+ \w+/],
    ["something to eat algae", /\b\d+ \w+/],
    ["suggest a centrepiece fish", /\b1 \w+/],
    ["what are good tank mates for pearl gouramis", /pearl gouramis.*\d+ \w+/],
    ["recommend a cheap schooling fish", /\b\d+ \w+/],
    ["any fish that eat snails for the top of the tank", /snail|couldn’t find a match/],
    ["what fish is best for a 6 year old", /\b\d+ \w+/],
    ["what is the easiest fish to keep", /\b\d+ \w+/],
    ["what can i put with my cherry shrimp", /cherry shrimp.*\d+ \w+/],
    ["any active fish for the top of the tank", /\b\d+ \w+/],
    ["what fish go well with corydoras", /Sterba's corydoras.*\d+ \w+/],
    ["which tetras can i keep", /\b\d+ .*tetras/],
    ["what fish can live without a heater", /\b\d+ \w+/],
    [
      "i have a 30 litre tank with a betta what else can i add",
      /find a match|^For bettas, consider/,
    ],
    [
      "i have 1 betta and 6 corydoras in 80 litres what else can i add",
      /^For bettas and .*corydoras, consider/,
      "info",
    ],
    ["i have 2 goldfish in 100 litres what else can i put in", /too small for .*goldfish/, "no"],
    ["what can live with discus", /too small for discus/, "no"],
  ],
  "suggest-plants": [
    ["Can I add a red plant?", /These would grow well here/],
    ["what plants will goldfish not eat", /These would grow well here/],
    ["what plants can I grow without co2", /\w+, .* and \w+/],
    ["which carpet plants would work", /\w+, .* and \w+/],
    ["suggest some floating plants", /water sprite|frogbit|salvinia/i],
    ["best plants for the background", /\w+, .* and \w+/],
    ["what plants should I get", /\w+, .* and \w+/],
    ["cheap plants", say.basics.cheapPlants],
  ],
  remove: [
    ["which fish should i get rid of first", say.animals.rehomeNone],
    ["What if I remove the pearl gouramis?", say.animals.removeFine("the pearl gouramis")],
    ["what happens if I take out 4 cardinal tetras", say.animals.removeFine("4 cardinal tetras")],
    ["should i rehome my harlequin rasboras", /resolve the problem .*harlequin rasboras/],
    ["take out the java fern", say.plants.removed("Java fern")],
  ],
  swap: [
    [
      "replace the harlequin rasboras with ember tetras",
      say.animals.swapYes("harlequin rasboras", "10 ember tetras"),
      "yes",
    ],
    [
      "swap my pearl gouramis for a betta",
      /^Better not\. Bettas may hunt adult cherry shrimp/,
      "maybe",
    ],
    [
      "should I get ember tetras instead of cardinal tetras",
      say.animals.swapYes("cardinal tetras", "10 ember tetras"),
      "yes",
    ],
  ],
  plant: [
    ["Will java fern grow in my tank?", say.plants.yes("Java fern"), "yes"],
    ["where should I plant vallisneria", say.plants.where.background("straight vallisneria")],
    ["can I grow monte carlo", /^.*monte carlo.*$/i, "yes"],
    ["does anubias need soil", say.plants.needNoSoil("Anubias barteri"), "no"],
    ["how do i plant java moss", say.plants.where.hardscape("Java moss")],
    ["can i add amazon swords", say.plants.yes("Amazon sword"), "yes"],
  ],
  material: [
    ["Is it safe to put a marble statue in the tank?", say.materials.hardens("marble"), "no"],
    ["can i use brass", say.materials.no("brass"), "no"],
    ["are seashells ok", say.materials.hardens("seashells"), "no"],
    ["is driftwood going to change my pH", /lower pH a little/],
    ["is seiryu stone safe", say.materials.hardens("seiryu stone"), "no"],
    ["can I put lego in my aquarium", /./, "info"],
    ["can i use wood from my garden", /hardwood branches/, "yes"],
    ["is copper safe for my shrimp", say.materials.no("copper"), "no"],
    ["can i add a ceramic mug as decoration", /glazed ceramic/, "yes"],
    ["does limestone raise ph", say.materials.effectUp("limestone", "both"), "yes"],
    ["do alder cones lower ph", say.materials.effectDown("alder cones", "ph"), "yes"],
    ["can I use alder cones", say.materials.shifts.lowers("alder cones", "ph"), "maybe"],
    ["is cholla wood good for shrimp", /cholla wood/i],
    ["can i use ohko stone", /dragon stone/i],
    ["Can I use peat?", /peat/, "maybe"],
    ["can i put peat moss in my filter", /peat/, "maybe"],
    ["Can I use gypsum?", say.materials.hardens("gypsum"), "no"],
    ["is alabaster ok", say.materials.hardens("alabaster"), "no"],
  ],
  substrate: [
    ["Which substrate is best for plants?", /gravel|soil/i],
    ["What is the best substrate for plants?", /^Fine gravel/],
    ["Is sand or soil better for plants?", /sand|rooted plants/],
    ["Would soil be better for my plants?", /root tabs/],
    ["Is ADA Amazonia good for shrimp?", /suits your tank/, "yes"],
    ["Which substrate is best for corydoras?", /sand.*Sterba's corydoras/i],
    ["do I need aqua soil", /root tabs|soil is worth using/],
    ["how much gravel do i need", /\d+ L.*\d+ kg/],
    ["how deep should the substrate be", /\d+ to \d+ cm/],
    ["can I switch to sand", say.materials.yes("pool filter sand"), "yes"],
    ["can I switch to aragonite sand", say.materials.hardens("aragonite sand"), "no"],
    ["is aragonite sand ok for cardinal tetras", say.materials.hardens("aragonite sand"), "no"],
    ["should I use sand or gravel", /sand/],
    ["is gravel ok for corydoras", /not ideal for Sterba's corydoras/, "maybe"],
  ],
  light: [
    ["How long should my lights be on?", say.light.hours("7 to 8")],
    ["should i turn off the light at night", say.light.nightOff, "yes"],
    ["is my light strong enough", say.light.enough("medium"), "yes"],
    ["do i need a stronger light for plants", say.basics.plantLight],
    ["can i leave the light on all night", say.light.night, "no"],
    ["do i need a light if i have no plants", say.light.noPlants],
  ],
  co2: [
    ["Do I need CO2?", say.co2.no, "no"],
    ["is co2 dangerous for my fish", say.co2.target],
    ["how much co2 should i inject", say.co2.target],
  ],
  filter: [
    ["Is my filter big enough?", say.filter.enough, "yes"],
    ["what filter do i need", /canister filter/],
    ["how often should I clean the filter", say.filter.clean],
    ["should i add a second filter", say.filter.oneEnough, "no"],
    ["is the flow too strong for my gouramis", say.filter.gentleEnough, "yes"],
    ["can i use two filters", say.filter.twoFine, "yes"],
    ["can i turn off the filter at night", say.filter.night, "no"],
    ["how long can a filter be off", say.filter.offFor],
    ["is a sponge filter enough", /filter/, "yes"],
  ],
  heater: [
    ["What heater do I need?", /\d+ W/],
    ["what size heater do I need", /\d+ W/],
    ["do i need a heater", /./, "yes"],
    ["does a betta need a heater", /./, "yes"],
  ],
  lid: [
    ["do i need a lid", /./],
    ["can i leave the lid off", /./],
  ],
  temperature: [
    ["What temperature should my tank be?", /25 °C/, "yes"],
    ["can I raise the temperature to 28", /28 °C/, "no"],
    ["is 30 degrees too hot", /30 °C/, "no"],
    ["my tank is 31C what do i do", /31 °C/, "no"],
    ["its too warm in summer", /./, "info"],
  ],
  reading: [
    ["Nitrite is 1 ppm, what do I do?", /nitrite.* 1 ppm\. Act now\.$/],
    ["is ph 8 ok for neon tetras", /8\.0 is too high for neon tetras/],
    ["my ammonia is 0.5", /ammonia.* 0\.5 ppm\. Act today\.$/],
    ["nitrate is 80 ppm", say.water.nitrate("80 ppm", 20)],
    ["0 ammonia 0 nitrite 20 nitrate, is that ok", say.water.allGood, "yes"],
    ["is ph 8.2 too high", /^A pH of 8\.2 is too high for/],
    ["my kh is 1", say.water.lowKh],
    ["ph is 7 and gh is 8, kh 3", say.water.allGood, "yes"],
    ["ammonia 2 and my fish are gasping", /ammonia.* 2 ppm is dangerous\. Act now\.$/],
    ["no3 40 no2 0.25 nh3 0", /nitrite.* 0\.25 ppm\. Act today\.$/],
  ],
  parameter: [
    ["what ph should my tank be", /6\.8/, "yes"],
    ["how do I lower my pH", say.water.leaveIt("pH", "6.8")],
    ["how do i raise kh", say.water.how.kh.raise],
    ["is my water too hard", /6 dGH/],
    ["what water parameters do my fish need", /pH 6\.5 to 7\.0.*4 to 10 dGH.*24 to 26 °C/],
    ["why is my nitrate high", say.water.nitrateWhy],
    ["what is a good ph", /6\.8/, "yes"],
    ["What water quality do my animals need?", /pH 6\.5 to 7\.0/],
  ],
  // The headline says what it is and how soon to act. answers.test.ts looks at the steps.
  health: [
    ["my fish have white spots", /like ich\. Act today/],
    ["My fish are gasping at the surface", /^Gasping at the surface: act now/],
    ["my neon tetras have white spots", /like ich\. Act today/],
    ["betta is not eating", /^Not eating: act this week/],
    ["my cardinal tetras keep dying", /act now/],
    ["there is a cotton like growth on my fish", /like cotton wool fungus\. Act this week/],
    ["my shrimp are dying", say.health.several],
    ["why is my water cloudy", /bacterial bloom/i],
    ["my corydoras has red gills and is breathing fast", /^Gasping at the surface: act now/],
    ["my anubias leaves are turning yellow", /anubias rhizome rot/i],
    ["how do I treat ich", /^Ich: act today/],
    ["my fish is swimming upside down", /swim bladder.*Act now/],
    ["there are tiny white worms on the glass", /^(Planaria|Detritus worms|Harmless flatworms): /],
    ["my plants are melting", /new plant melt/],
    ["my heater is stuck on", /^Heater stuck on: act today/],
    ["my filter stopped working", /^Filter stopped working: act today/],
    ["my tank is leaking", /leak.*act today/i],
    ["how do I get rid of snails", /^Pest snail outbreak: there is no rush/],
    ["how do I get rid of bladder snails", /^Pest snail outbreak: there is no rush/],
    ["how do I treat swim bladder disease", /swim bladder/i],
    ["what is new tank syndrome", /ammonia and nitrite|bacteria/],
    ["New tank syndrome", /^New tank syndrome: act today/],
    ["how do i avoid new tank syndrome", /With no animals present/],
    ["my betta has a big belly and his scales stick out", /like dropsy\. Act today/],
    ["neon tetra lost its colour", /loss of colour/i],
    ["betta fins are ripped", /injury/],
    ["my pearl gourami is bullying the tetras", /^Aggression and bullying/],
    ["my snail is floating", /^Snail not moving/],
    ["my pleco is eating my plants", /grazing fish/],
    ["the power is out what do i do", /^Power cut: act today/],
    ["how long can fish survive without power", /^Power cut: act today/],
    ["my fish are all at the top of the tank breathing", /^Gasping at the surface: act now/],
    ["my fish are dying and the water is cloudy", /act now\.$/i],
    ["ph is 8 and my tetras look pale and wont eat", /^Not eating/],
    ["my filter is loud", /^Noisy filter/],
    ["heater exploded", /shock.*act today/],
    ["why did my tank crack", /cracked tank: act today/],
    ["electric shock from tank", /shock.*act today/],
    ["my ph crashed", /^pH crash: act today/],
    ["my toddler put soap in the tank", /^Change half the water now/],
    ["my kid poured juice in the tank", /household chemical.*Act today/],
    ["is it too late to save my fish", /test the water first/],
    ["one eye is big", /like popeye/],
    ["java fern has brown spots", /java fern/i],
    ["how do i seal a leaking tank", /^Leaking or cracked tank: act today/],
    [
      "bought 5 tetras yesterday 2 dead today",
      /^(New fish keep dying|Several fish dead at once): act today/,
    ],
    ["why do my fish chase each other", /^Aggression and bullying/],
    ["my fish has a hole in its head", /like hole in the head/],
    ["tiny bugs in the water", /^Copepods/],
    ["filter stopped after cleaning", /^Filter stopped working: act today/],
    ["how to get rid of snails without killing shrimp", /snail/],
    ["my fish has a red sore on its side", /(?<!Act now\.)$/],
  ],
  algae: [
    ["green spots on the glass", /green spot algae/],
    ["How do I get rid of algae?", say.algae.headline],
    ["black beard algae on my plants", /^Black beard algae: act this week/],
    ["bba", /like black beard algae\. Act this week/],
    ["green water", /^Green water: act this week/],
    ["brown dust on everything", /like brown algae\. There is no rush/],
    ["why do i have so much algae", say.algae.headline],
    ["does algae hurt fish", say.algae.harmless],
    ["what eats black beard algae", /Siamese algae eaters .* eat some of it/],
    ["do amano shrimp eat hair algae", /^Amano shrimp .* graze it/],
    ["is green water bad for my fish", say.health.harm["act-this-week"]],
    ["staghorn algae", /^Staghorn algae: act this week/],
  ],
  cycle: [
    ["When can I add fish?", say.cycle.readyIf(["ammonia", "nitrite"]), "maybe"],
    ["can i add fish on day 1", /^Not yet\./],
    ["how long does cycling take", /\d+ (to \d+ )?weeks/, "info"],
    ["is my tank cycled", say.cycle.cycledIf(["ammonia", "nitrite"]), "maybe"],
    ["how do i cycle a tank", say.cycle.steps],
    ["new tank set up yesterday can i add fish today and how many", /^Not yet/],
    ["can i put fish in on the first day", /^Not yet/],
    ["can I speed up the cycle", say.cycle.faster, "yes"],
  ],
  "water-change": [
    ["How much water should I change?", /\d+%.*\d+ L/],
    ["how often should i do water changes", /\d+%.*\d+ L/],
    ["do i really need to change the water", /nitrate/],
    ["can i change 90% of the water", /90%/],
  ],
  cost: [
    ["What do I need to buy?", /filter, heater/],
    ["how much does it cost to run", /\$\d+ to \$\d+/],
    ["What will this tank cost me?", /\$[\d,]+ to \$[\d,]+/],
    ["how can I make it cheaper", /used/],
    ["how much are cardinal tetras", /cardinal tetras.*\$\d+ to \$\d+/],
    ["how much does a betta cost", /betta costs.*\$\d+ to \$\d+/],
    ["how much electricity will the heater use", /\$\d+ to \$\d+/],
    ["How much does it cost to feed a betta?", /^Food for 1 betta.*\$\d+ to \$\d+ a month/],
    ["what does fish food cost per month", /food.*\$\d+ to \$\d+ a month/i],
    ["how much does an aquarium cost per year", /\$\d+ to \$\d+ a year/],
    ["how much does a filter cost", /^Filter: about \$\d+ to \$\d+\.$/],
  ],
  feeding: [
    ["how often should I feed corydoras", /^Feed Sterba's corydoras once a day/],
    ["How much does a betta eat?", /^1 betta needs about 0\.0\d g/],
    ["how much do I feed betta fry", /^10 betta fry need about 0\.0\d g/],
    ["what do cherry shrimp eat", /cherry shrimp.*(algae|biofilm)/],
    ["am i overfeeding", /two minutes/],
    ["how many times a day should i feed my fish", say.feeding.often],
    ["can i feed my fish once every two days", say.feeding.everyOther],
    ["do corydoras need special food", /Sterba's corydoras.*pellets/],
  ],
  care: [
    ["How active are pearl gouramis?", say.care.activity[1]("pearl gouramis")],
    ["Are neon tetras lively or calm?", say.care.activity[2]("neon tetras")],
    ["Which of my fish is the most active?", /^Your .* are the most active\.$/],
    ["Do cardinal tetras need a group?", say.animals.company("cardinal tetras", 10), "yes"],
    ["is it cruel to keep a betta in a small tank", /^Bettas need a tank of at least/],
    ["how many females per male guppy", say.basics.sexRatio],
    ["how big do pearl gouramis get", /pearl gouramis.*12 cm/i],
    ["How do I breed cherry shrimp?", /cherry shrimp/i],
    ["how can I tell male and female gouramis apart", /^Males/],
    ["how long do cardinal tetras live", /cardinal tetras.*\d+ to \d+/i],
    ["tell me about corydoras", /Sterba's corydoras/],
    ["are tiger barbs aggressive", /tiger barbs/i],
    ["do goldfish need a big tank", /^Goldfish need a tank of at least/],
    ["how long do fish live", /\d+ to \d+ years/],
    ["can i keep one goldfish in a bowl", /^Goldfish need a tank of at least/],
    ["is it cruel to keep a betta in a bowl", /^Bettas need/],
    ["what temperature and ph do bettas need and how big a tank", /bettas/i],
    ["what temperature do discus need", /discus.*28 to 30 °C/i],
  ],
  compare: [
    ["what is the difference between neocaridina and caridina", /cherry shrimp/i],
    ["ember tetras or neon tetras", /(ember|neon) tetras/i],
    ["canister filter vs hang on back", /hang-on-back filter.*canister/],
    ["cardinal tetra vs neon tetra", /(cardinal|neon) tetras/i],
  ],
  define: [
    ["What is GH?", /minerals/],
    ["what does cycling mean", /microbes/],
    ["what is a drop checker", /indicator fluid/],
    ["whats bioload", /waste/],
  ],
  status: [
    ["Is my tank overstocked?", /\d+%/, "yes"],
    ["how is my tank doing", /./, "maybe"],
    ["is anything wrong with my tank", /./, "maybe"],
    ["how full is my tank", /\d+%/],
  ],
  tasks: [
    ["How long does it take each week?", /^Allow about \d+ minutes a week\.$/],
    ["What do I need to do this week?", /\d+/],
    ["what maintenance does my tank need", /\d+/],
  ],
  tank: [
    ["Is my floor strong enough?", /\d+ kg/],
    ["How heavy is my tank?", /\d+ kg/],
    ["how many litres is my tank", /182 L/],
    ["can my desk hold a 60 litre tank", say.basics.stand],
  ],
  medicine: [
    ["can i put copper in with my shrimp", say.medicines.copper("cherry shrimp"), "no"],
    ["can i put medicine in with my corydoras", say.medicines.which, "maybe"],
    ["can i use salt with corydoras and shrimp", /^Not in this tank/, "no"],
  ],
  legal: [
    ["is water hyacinth legal", say.legal.restricted("water hyacinth"), "maybe"],
    ["is java fern banned", say.legal.none("Java fern"), "info"],
    ["can i buy glofish in germany", /restrict/, "maybe"],
  ],
  air: [
    ["Can I add an air stone?", /surface/],
    ["should i get an air pump", /surface/],
  ],
  marine: [
    ["can i keep clownfish", say.general.marine, "no"],
    ["can I turn this into a saltwater tank", say.general.marine, "no"],
  ],
  help: [
    ["hello", say.general.help],
    ["what can you do", say.general.help],
  ],
  // Answers from the articles. The words are the library's own.
  general: [
    ["the water smells bad", say.basics.smell],
    ["is it safe to siphon with my mouth", say.basics.siphonByMouth, "no"],
    ["i have a sore on my hand after cleaning the tank", say.basics.soreHand],
    ["can i touch the water while the heater is plugged in", say.basics.hands],
    ["can i dump my goldfish in the river", say.basics.release, "no"],
    ["how do i put down a sick fish", say.basics.euthanasia],
    ["can i add dyed glassfish", say.basics.dyed, "no"],
    ["can i use a fish to cycle the tank", say.basics.fishInCycle, "no"],
    ["one yellow lab is holding eggs in her mouth and not eating", say.basics.holding],
    ["what snail should i get", /snail|nerite/i],
    ["what eats snails", say.basics.snailEaters],
    ["how do I do a water change", /water/],
    ["how do i move an aquarium", say.basics.moving],
    ["can i use the filter from my friends tank", say.basics.usedFilter, "yes"],
    ["can fish live without a filter", say.basics.filterNeeded],
    ["do i need to clean the gravel", say.basics.vacuum],
    ["is a heater safe in a tank with kids around", say.basics.heaterChildren],
    ["i dropped my phone in the tank", say.basics.droppedIn],
    ["my tank has a scratch", say.basics.scratched],
    ["how high should the water be", say.basics.waterHeight],
    ["do i need a cleanup crew", say.basics.cleaners, "maybe"],
    ["do plecos clean the tank", say.basics.cleaners, "maybe"],
    ["can i eat my aquarium fish", say.basics.eatingThem, "no"],
    ["do i add conditioner for the whole tank or just new water", say.basics.conditionerDose],
    ["what should ammonia be", say.basics.zero],
    ["can i top up with tap water", say.basics.topUp],
    ["can i use garden soil", say.basics.gardenSoil, "no"],
    ["how do i get snails off new plants", say.basics.plantQuarantine],
    ["the filter is full of brown stuff", say.basics.dirtyFilter],
    ["how do i know if my fish is happy", say.basics.stressed],
    ["what happens if the heater breaks", say.basics.heaterFault],
    ["my wood is floating", say.basics.floatingWood],
    ["is beach sand ok", say.basics.collected, "maybe"],
    ["do i need salt in a freshwater tank", say.basics.salt, "no"],
    ["how do i cool the tank in summer", say.basics.heatWave],
    ["is sunlight bad for the tank", say.basics.sunlight],
    ["how much is a 60 litre tank", say.basics.tankPrice],
    ["is my tank safe around a toddler", /if an adult looks after it/, "maybe"],
    ["what do i do first when i get home with the fish", say.basics.newArrivals],
    // The fallback offers guides by their title.
    ["Reading fish behaviour and activity levels", /^The guide/],
    ["can fish drown", say.basics.drowning, "yes"],
    ["how do i set up a new tank", say.basics.startHere],
    ["how to start an aquarium", say.basics.startHere],
    ["What should I feed my fish?", /food/],
    ["how do I acclimate new fish", say.basics.bagTime],
    ["can I go on holiday for two weeks", say.basics.longHoliday],
    ["going away for a week who feeds the fish", say.basics.holiday],
    ["do i need a quarantine tank", /30 days/],
    ["i forgot to add dechlorinator what now", say.basics.forgotConditioner],
    ["is chlorine bad for fish", /harms fish/],
    ["is distilled water good for fish", /lacks minerals/],
    ["can i use soap to clean the tank", say.basics.soap, "no"],
    ["can i use medicine with shrimp", say.basics.medicineShrimp, "maybe"],
    ["can i feed my fish bread", say.basics.humanFood, "no"],
    ["my shrimp shed its skin is it dead", say.basics.emptyShell],
    ["one of my fish died should i do a water change", say.basics.deadFish],
    ["can i release my fish in a pond", say.basics.release, "no"],
    ["can i get sick from my fish tank", say.basics.peopleIll],
    ["can i get electrocuted by my fish tank", /RCD/, "maybe"],
    ["is a fish tank good for kids", say.basics.children, "maybe"],
    ["my guppies had babies what now", say.basics.newborn],
    ["why do my corys keep going to the surface", say.basics.corydorasAir],
    ["what is the meaning of life", /freshwater aquariums/],
  ],
};

const rows = Object.values(QUESTIONS).flatMap((list) =>
  list.map(([question, headline, verdict]) => ({ question, headline, verdict })),
);

let desk: Desk;
beforeAll(async () => {
  desk = await openDesk();
});

const wordsOf = (a: Answer): string[] => [
  a.headline,
  ...textsOf(a),
  ...(a.sections ?? []).map((section) => section.title),
  ...a.actions.map((x) => x.label),
  ...a.facts.flatMap((f) => [f.label, f.value]),
  ...a.followUps,
  ...(a.choices ?? []).flatMap((c) => [c.label, c.question]),
];

const repeats = (texts: readonly string[]): string[] =>
  texts.filter((text, i) => texts.indexOf(text) !== i);

describe("questions about a tank", () => {
  it.each(rows)("$question", ({ question, headline, verdict }) => {
    const answer = desk.ask(question);
    if (typeof headline === "string") expect(answer.headline).toBe(headline);
    else expect(answer.headline).toMatch(headline);
    if (verdict) expect(answer.verdict).toBe(verdict);
  });
});

describe("what the answers take from the library", () => {
  it("finds the part that each beginner's question points at", () => {
    for (const { from, headline } of BASICS)
      if ("problem" in from) expect(desk.kb.problemsById.get(from.problem), headline).toBeDefined();
      else if ("species" in from)
        expect(desk.kb.speciesById.get(from.species)?.[from.part], headline).toBeTruthy();
      else {
        const sections = desk.kb.articlesById.get(from.article)?.sections ?? [];
        expect(
          sections.map((s) => s.heading),
          headline,
        ).toContain(from.section);
      }
  });

  it("has first steps that can be read in an emergency", () => {
    for (const { id, firstSteps } of desk.kb.problems)
      for (const step of firstSteps) {
        expect(step.split(/\s+/).length, `${id}: ${step}`).toBeLessThanOrEqual(20);
        expect(step).not.toMatch(/\d per ?cent\b/);
      }
  });
});

/** The same questions in other states of the tank, where other branches answer. */
const STATES = {
  running: communityTank(),
  planning: communityTank({ status: "planning", startedAt: null }),
  cycling: communityTank({ status: "cycling", startedAt: "2026-06-01T00:00:00.000Z" }),
  empty: communityTank({ livestock: [], plants: [] }),
};
/** Words. Sentences from the library may run a little longer than the advisor's own. */
const LONGEST_HEADLINE = 21;
/** Hundreds of answers in one go. */
const SLOW_MS = 60_000;

describe("every answer, whatever state the tank is in", () => {
  const offered = new Set<string>();

  it.each(Object.entries(STATES))(
    "reads well and can be acted on: %s",
    (_, design) => {
      for (const { question } of rows) {
        const a = desk.ask(question, design);
        expect(a.by, question).toBe("local");
        expect(a.headline, question).toMatch(/[.:]$/);
        expect(a.headline.split(" ").length, question).toBeLessThanOrEqual(LONGEST_HEADLINE);
        for (const text of wordsOf(a))
          expect(text, question).not.toMatch(
            /undefined|NaN|null|\[object|Infinity| {2}|[!\u2014\u2192]| [,.]|\.\./,
          );
        // Nothing is said twice, in the headline, the steps, the reasons or below a heading.
        expect(repeats([a.headline, ...textsOf(a)]), question).toEqual([]);
        expect(a.steps?.length ?? 1, question).toBeGreaterThan(0);
        expect(a.sections?.every((section) => section.points.length > 0) ?? true).toBe(true);
        expect(repeats(a.actions.map((x) => x.label)), question).toEqual([]);
        expect(a.actions.length, question).toBeLessThanOrEqual(4);
        expect(a.followUps.length, question).toBeLessThanOrEqual(3);
        for (const action of a.actions) {
          if (action.type === "open") expect(desk.kb.get(action.kind, action.id)).toBeDefined();
          else if (action.type !== "open-page" && action.type !== "water-change")
            expect(applyAction(design, action), question).not.toEqual({});
        }
        for (const source of a.sources)
          expect(desk.kb.get(source.kind, source.id), question).toBeDefined();
        for (const next of [...a.followUps, ...(a.choices ?? []).map((c) => c.question)])
          offered.add(next);
      }
    },
    SLOW_MS,
  );

  it(
    "offers only questions that it understands",
    () => {
      expect(offered.size).toBeGreaterThan(100);
      const [beforeTitle] = say.general.near("|").split("|");
      for (const question of offered) {
        const { headline } = desk.ask(question);
        expect(headline, question).not.toBe(say.general.unknown);
        expect(headline.startsWith(beforeTitle), question).toBe(false);
      }
    },
    SLOW_MS,
  );
});

it("reads the full name of a species as that species, and a bare kind as the one in the tank", () => {
  const rams = communityTank({ livestock: [{ speciesId: "bolivian-ram", count: 2 }] });
  expect(desk.ask("can I add 2 ram cichlids", rams).headline).toMatch(/ram cichlids/i);
  expect(desk.ask("can I add 2 more rams", rams).headline).toMatch(/Bolivian rams/);
});
