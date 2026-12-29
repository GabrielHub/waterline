import { singular } from "../../data/names";

/**
 * Words that say much the same, one subject on each line. The model learns the subject along with the word, so that a
 * word it never met in the examples ("leccy") still sounds like the ones it knows ("electricity").
 */
const SUBJECTS = `
money: cost costs costing price prices pricey pricing priced money pay paying paid payment budget cheap cheaper cheapest expensive afford affordable spend spending spent quid bucks euro euros dollar dollars pound pounds pence penny cash fortune bill bills worth value fee fees save saving savings bargain deal discount sale economical costly skint broke wallet pocket investment refund
electricity: electricity electric electrical leccy power energy watt watts wattage kwh mains current volt volts voltage consumption meter
shock: shock shocks shocked zap zapped zapping tingle tingles tingling tingled buzz jolt electrocute electrocuted electrocution prickle
plugs: plug plugs plugged unplug unplugged socket sockets outlet extension cable cables cord lead leads wire wires wiring adapter
powercut: outage blackout powercut fuse tripped generator ups offline
second-hand: used secondhand preowned preloved refurbished gumtree ebay facebook marketplace craigslist vinted freecycle inherited handmedown
shop: shop shops store stores petshop retailer supermarket online amazon website dealer seller breeder order ordering delivery delivered deliver shipping shipped post courier buy buying bought purchase purchased pick picked petsmart petco aquarist lfs
heavy: heavy weigh weighs weight weighing kilo kilos kg tonne tonnes ton load loads heavier hefty lbs stone
building: floor floorboards joists upstairs downstairs ceiling storey ground concrete wooden attic loft basement cellar flat apartment landlord
furniture: desk table shelf shelves shelving bookshelf bookcase cabinet cupboard sideboard dresser drawers stand counter countertop worktop unit furniture kallax ikea nightstand bedside commode chest wardrobe bench stool trolley
room: room bedroom kitchen lounge living hallway hall bathroom office study corner spot place position placed somewhere conservatory garage nursery classroom dorm corridor porch
sun: sun sunlight sunny sunshine window windowsill sill daylight south facing skylight rays conservatory balcony
warm: hot warm warmer heat heated heating heatwave boiling boil overheating overheat overheated summer scorching tropical roasting melting sweltering hotter warmed
cold: cold cool cooler chilly chill chilled freezing frozen freeze winter unheated ice icy frost draught colder cooling radiator fan
temperature: temperature temp temps degree degrees celsius fahrenheit thermometer thermostat lukewarm
clock: hour hours minute minutes timer time clock schedule morning evening noon midday afternoon lunchtime bedtime
night: night nights nighttime overnight dark darkness evening midnight asleep bedtime
waiting: wait waiting patience patient impatient patiently ages forever long longer yet still when until soon eventually
weeks: week weeks month months day days fortnight daily weekly monthly
speed: fast faster quick quicker quickly speed speedy shortcut hurry rush boost accelerate instant instantly immediately trick sooner
start: start starting started begin beginning beginner beginners newbie novice noob new first setup starter rookie learner
steps: steps step instructions guide tutorial walkthrough explain procedure process method way practical
done: done finished complete completed ready over cycled established mature matured
lots: many lots loads plenty tons hundreds dozens thousand numerous heaps
excess: too excessive overkill overdo overdone overdoing overstocked overcrowded crowded cramped packed crammed full squeezed rammed busy
few: few couple handful several pair trio duo
more: more another extra additional added spare further
size: size big bigger biggest large larger small smaller smallest tiny huge little mini nano giant enormous massive litre litres gallon gallons volume dimensions measurements length width height long wide tall space room roomy capacity
bowl: bowl bowls vase jar jars cup tub bucket bottle
grow: grow grows growing grown growth adult mature stunted outgrow outgrown outgrew upgrade
old: old older age aged ages elderly years year lifespan birthday oldest senior geriatric ancient
live: live lives living life lifespan survive survives expectancy alive longevity
die: die dies died dying dead death deaths deceased perished kill killed killing kills lost losing loss passed goner corpse body bodies croaked popped fatality casualties lifeless belly lose funeral
save-life: save saved rescue recover recovery recovering survive heal heals healing cure cured improve better pull
suffer: suffer suffers suffering euthanise euthanize euthanasia humane humanely mercy kindest gentlest misery clove painless peacefully vet
bury: bury buried flush flushing bin toilet compost garden dispose disposal grave
sick: sick ill unwell poorly illness disease diseased infected infection wrong strange weird odd off funny unhealthy ailing bug sickly peaky symptoms
medicine: medicine medication medicate medicated meds treat treating treated treatment cure antibiotic antibiotics antibacterial antifungal remedy dose melafix pimafix esha kanaplex furan waterlife praziquantel methylene paraguard tonic drops tablets
salt: salt salts epsom salted salting saline
fungus: fungus fungal cotton cottony fluff fluffy fuzz fuzzy furry mould mouldy wool wooly woolly mold hairy cotton-wool tuft tufts
spots: spot spots dot dots speck specks speckle speckled freckles sprinkled grains pimples spotty dotted salt sugar sand
white: white whitish pale paler milky cream creamy ghostly translucent transparent opaque clear glassy
colour: colour colours coloured colourful colouration bright brighter brightest vivid vibrant shiny red blue green orange yellow purple pink neon rainbow
fade: fade fades faded fading pale paler dull lost losing darker dark darkening black grey washed
red: red reddish redness bloody blood bleeding bled inflamed inflammation sore sores ulcer raw pink streaks veins bruise
wound: wound wounds wounded injury injured hurt hurts cut cuts scratch scratched scrape scraped graze gash bite bitten bites scar torn burn burnt burned missing scales damaged bashed
swollen: swollen swell swelling bloat bloated bloating fat fatter round big bulge balloon ballooned puffed puffy huge distended inflated barrel tummy belly stomach abdomen pinecone podgy tubby plump
lump: lump lumps bump bumps growth tumour tumor cyst wart nodule bubble blob ball
thin: thin thinner skinny skinnier bony bones hollow sunken pinched emaciated wasting starved starving underweight knife slim ribs
eye: eye eyes eyeball eyeballs blind sight pupil popeye bulging
fins: fin fins tail tails finnage dorsal pectoral
torn: torn ragged frayed shredded tattered split splits ripped nibbled holes shorter rot rotting chewed bitten melting jagged tatty
clamped: clamped clamp folded closed pinched tight shut tucked
breathing: breathe breathes breathing breath breathless gasp gasps gasping gulp gulping gills gill panting puffing suffocate suffocating heavily mouthing oxygen airless
surface: surface top waterline upper air
bottom: bottom floor ground gravel sand lower below underneath
lying: lying lies lay lays laying sits sit sitting rests resting still motionless lazy lethargic tired weak inactive sluggish listless limp slumped moping sulking parked
hide: hide hides hiding hid hidden behind shy scared cave corner disappear vanishes coward skittish timid nervous
missing: missing vanished disappeared gone lost find found cant nowhere counted search searched escaped awol
balance: upside sideways side float floats floating tilted leaning buoyancy balance roll rolling spinning sink sinks sinking swimbladder bladder vertical nose head capsized wobbly wonky
erratic: dart darts darting twitch twitches twitching jerk jerky spin spins spinning circles crazy frantic zoom zooming crash crashes crashing shoot shooting flash bolting spasm spasms shaking shimmy shaky wobble convulsing erratic erratically race racing
rub: rub rubs rubbing scratch scratches scratching scrape scraping flick flicking flash flashes flashing itch itchy itching
pacing: pace paces pacing surf surfing glass laps patrol patrols back forth restless
fight: fight fights fighting chase chases chasing bully bullies bullying attack attacks attacking nip nips nipping bite bites biting aggressive aggression aggro territorial mean harass harassing terrorise pick picks picking violent war beat beating hassle hassling
peaceful: peaceful calm gentle friendly docile temperament nature aggressive character placid
together: together with mix mixed mixing share live compatible compatibility coexist cohabit get along tankmate tankmates mates mate companion companions community combine combination alongside
lonely: lonely alone lonesome loner solo single solitary friend friends buddy buddies company companion companionship group groups school schools schooling shoal shoaling pair partner wife girlfriend boyfriend mate pal social minimum
add: add adding added put putting get getting introduce throw chuck include stick pop slip plonk squeeze fit
suggestion: suggest suggestion suggestions recommend recommendation recommendations recommended ideas idea options choice choose advice inspiration good best nice interesting cool stocking list candidates pick picks
easy: easy easiest easier simple simplest hardy hardiest beginner foolproof bulletproof undemanding forgiving tough unkillable idiotproof lowmaintenance difficult hard hardest harder tricky fussy demanding advanced challenge challenging
swap: swap swaps swapping swapped replace replaced replacing replacement exchange trade switch switching instead change
leave: remove removing removal rid take out rehome rehomed rehoming return returns give giving away adopt adoption donate donating sell selling surrender leave goes unwanted part charity
release: release releasing released free freedom river lake stream canal wild sea ocean creek nature loose
pond: pond ponds outside outdoors garden outdoor patio yard balcony barrel
food: food foods feed feeds feeding fed eat eats eating ate diet nutrition meal meals pellet pellets flake flakes wafer wafers granules bloodworm bloodworms daphnia brine artemia tubifex krill mysis frozen dried live snack snacks treat treats
kitchen: bread rice cheese meat ham chicken beef pasta egg eggs peas pea cucumber courgette zucchini lettuce spinach carrot broccoli banana apple fruit vegetable vegetables veg veggies crisps biscuit biscuits toast crumbs cereal potato pumpkin beefheart sausage leftovers human noodles sweetcorn kale cabbage
hungry: hungry hunger starving starve starved starvation begging beg begs greedy appetite fasting fast skip skipped without forgot peckish
appetite: refuses refuse refusing refused ignores ignoring spits spitting spit fussy picky uninterested interest interested appetite touch wont stopped
overfeed: overfeed overfeeding overfed leftover leftovers uneaten waste wasted remains
holiday: holiday holidays vacation away trip travel travelling abroad weekend christmas easter leaving sitter babysitter neighbour neighbours feeder break gone business hospital back home visit
poo: poo poop poos pooing droppings dropping faeces excrement mess messy dirty waste filthy turd stringy
clean: clean cleaning cleaned cleaner cleans scrub scrubbing scrubbed scrape scraper wipe wiping wash washing washed rinse rinsing rinsed hoover hoovering vacuum vacuuming vac siphon syphon polish descale tidy spotless hygiene
soap: soap soapy detergent bleach vinegar disinfectant cleaner washing liquid sanitiser chlorine windex dettol fairy sponge chemical chemicals shampoo
fumes: spray sprayed spraying aerosol paint painting painted varnish perfume deodorant smoke smoking vape vaping candle candles incense hairspray freshener insecticide fumes flyspray polish glue bugspray
pets: cat cats kitten kitty dog dogs puppy pets paw paws hamster rabbit parrot ferret bird
child: child children kid kids toddler baby son daughter grandchildren grandson granddaughter nephew niece grandkids school year classroom teenager boy girl
people: people person human humans me us catch hand hands arm arms finger fingers skin family wife husband pregnant guests
contagious: contagious catching infectious spread spreads spreading catch infect others pass transmit transmitted contaminated
separate: separate separated separating isolate isolation quarantine quarantining quarantined hospital spare second divider alone move moved apart
bag: bag bags floating acclimate acclimatise acclimatize acclimation drip pour dump tip plastic net transport introduce release journey arrive arrived arriving
eggs: egg eggs spawn spawned spawning clutch laid lay laying lays hatch hatching hatched hatches berried fertile fertilised fertilized unfertilised infertile roe
babies: baby babies fry young juvenile juveniles offspring shrimplet shrimplets newborn kids little ones small tiny birth
pregnant: pregnant pregnancy gravid expecting expectant birth labour due preggers drop carrying gestation
breed: breed breeding breeds bred mate mating mates reproduce reproducing reproduction spawn multiply multiplying multiplied pair pairs courting courtship love
no-babies: stop prevent control contraception neuter sterile population explosion exploded overrun overpopulated reproducing hundreds
sex: male males female females boy boys girl girls gender sex sexing man woman lady he she guy guys ladies
sleep: sleep sleeps sleeping asleep slept nap naps napping rest resting awake wake snooze snoozing doze tired bed yawn
happy: happy happier sad unhappy mood feel feelings feeling stressed stress stressful relaxed content bored boring boredom depressed enjoy love loves comfortable miserable mental
toys: toy toys play plays playing playful entertain entertainment enrichment mirror ball tricks train
noise: noise noises noisy loud louder music tv speaker speakers drum drums bass party shouting tapping tap knock knocking bang banging thunder fireworks vibration vibrations piano drilling barking subwoofer hoover
rattle: rattle rattles rattling hum hums humming buzz buzzes buzzing gurgle gurgles gurgling grinding squeak squeaky vibrate vibrates vibrating quiet quieter silent silence click clicking racket
filter: filter filters filtration canister sponge hob internal external cartridge media impeller intake inlet outlet outflow spraybar pump turnover ceramic biomedia
flow: flow current stream strong stronger weak weaker pressure trickle trickling dribble dribbling gush jet blow blows blown blowing push pushes pushed pushing gentle gentler baffle slow slower turbulence
stopped: stopped stop stops broken broke breaks break fail failed failure working works worked faulty fault restart defective repair repaired kaput conked packed dead died off silent
heater: heater heaters heating heat thermostat watt watts
light: light lights lighting lamp lamps led leds bulb bulbs bright brightness dim dimmer lumens lumen par spectrum kelvin lit illumination glow
co2: co2 carbon dioxide diffuser bubbles bps regulator cylinder checker injection pressurised injected yeast
air: air airstone airstones airpump bubbler bubblers bubble bubbles aeration aerate aerator oxygen oxygenate oxygenated
lid: lid lids cover covered covers hood hoods net mesh top open uncovered rimless jump jumps jumping jumped jumper leap leaps leapt escape escapes escaped escaping climb climbs climbing crawl crawls crawling carpet floor
substrate: substrate gravel sand soil pebbles stones bed bottom pea fine coarse grain grains aquasoil silica bare
depth: deep deeper depth thick thickness layer inches inch cm centimetres bags bag kilos
rocks: rock rocks stone stones slate marble granite lava dragon seiryu limestone sandstone quartz pebble pebbles boulders brick bricks tiles
wood: wood driftwood bogwood branch branches root roots log logs stick sticks twig twigs spiderwood stump trunk oak bark beech cork mopani
decor: decoration decorations decor ornament ornaments castle shipwreck pirate skull statue plastic resin ceramic pot pots cave caves toy lego shells shell coral figurine
outside: outside outdoors forest wood beach river park garden found collected woods field picked seaside
safe: safe safely unsafe dangerous danger harm harmful harms toxic poison poisonous poisoned hurt hurts risk risky kill kills okay ok fine bad
plants: plant plants planted planting vegetation greenery weeds leaf leaves stem stems roots
jungle: jungle forest rainforest wild natural overgrown dense lush amazon biotope wilderness nature mossy swamp bush
look: look looks looking style aquascape aquascaping scape layout arrange design decorate beautiful pretty
planting: plant planting bury stick poke push tweezers deep shallow spacing apart root
attach: tie tied tying glue glued gluing superglue thread fishing line cotton fix fixed attach attached fasten wedge cable
trim: trim trimming trimmed cut cutting cuttings prune pruning snip scissors propagate thin tangled overgrown shorten
melt: melt melts melting melted mush mushy slimy slime soft transparent dissolve dissolving disintegrating falling apart
yellow: yellow yellowing yellowish pale chlorosis washed deficiency iron
rot: rot rots rotting rotten rotted brown browning black dying dies wilt wilting wilted decaying decay mouldering
holes: hole holes pinhole pinholes perforated perforations gaps swiss cheese pits
slow: slow slowly stalled stunted nothing grow leggy lanky stretched tall spindly
eaten: eat eats eating eaten ate nibble nibbles nibbled nibbling munch munching munched chew chewing chewed graze bite bites uproot uproots dig salad
fertiliser: fertiliser fertilise fertilising fertilisers nutrients nutrient iron potassium macro macros micro micros npk trace tabs tab liquid dose dosing tropica flourish
algae: algae alga algal bloom green slime film scum
hair: hair hairy thread threads threadlike string strings strands stringy filament filaments beard cobweb webs wool
slime: slime slimy sheet sheets mat mats blanket carpet peel peels cyano cyanobacteria slippery sticky film coating layer
dust: dust dusty powder powdery film coating grime glitter rust rusty gold golden velvet
black: black blackish dark tufts tuft beard brush bba
brown: brown brownish tea coffee rusty tan tannin tannins whisky whiskey beer amber stained tinted murky muddy yellow cola toffee
cloudy: cloudy cloud clouded milky murky hazy haze foggy fog misty opaque unclear bloom smoky
oily: oil oily greasy grease film petrol sheen slick scum skin rainbow layer
bubbles: bubble bubbles bubbling fizz fizzing fizzy foam foamy froth frothy beads pearls pearling champagne lemonade streaming soda
nest: nest nests bubblenest foam froth
smell: smell smells smelly smelling stink stinks stinky stinking stench odour odor pong whiff reek reeks eggy sulphur musty swampy rotten fishy
leak: leak leaks leaking leaked leaky drip drips dripping puddle puddles wet damp seep seeping seal silicone burst flood soaked flooding water carpet
crack: crack cracks cracked scratch scratches scratched chip chipped hairline scuff glass broken
evaporate: evaporate evaporates evaporated evaporating evaporation level levels drop drops dropped topup top low disappearing lower refill
change: change changes changing changed swap replace percent percentage renew fresh refresh partial
skip: skip skipped skipping miss missed forget forgot forgotten neglect neglected late behind lazy months
tapwater: tap taps faucet hose chlorine chloramine conditioner dechlorinator dechlorinate prime treated untreated straight stand letting mains
source: rain rainwater river well bottled mineral distilled ro osmosis reverse deionised spring filtered brita boiled borehole melted softened
test: test tests testing tested tester kit kits strip strips reagent reading readings result results measure measuring measured check numbers values level levels drops tube vial
wrong-test: wrong inaccurate accurate accuracy expired false contradict different differ trust reliable lying disagree
toxins: ammonia ammonium nitrite nitrites nitrate nitrates no2 no3 nh3 nh4 toxic poisoned spike spikes spiked
hardness: ph kh gh hardness hard soft softer acid acidic alkaline alkalinity buffer minerals calcium dkh dgh
lower: lower reduce lowering reducing decrease bring down drop remove get rid high
raise: raise increase raising up higher boost low
cycle: cycle cycled cycles cycling fishless bacteria nitrogen establish mature biofilter bacterial
bottle-bacteria: bacteria bacterial bottled bottle safestart stability culture probiotic tetra starter live quickstart
snails: snail snails infestation plague outbreak pest pests invasion invaded hitchhikers hitchhiker
worms: worm worms wormy wriggling wriggly squiggly maggots parasite parasites leech leeches planaria nematodes detritus bugs bug insects larvae creatures critters lice fleas
moult: moult moults moulting moulted molt molts molting molted shell shells skin exoskeleton shed shedding ring
visitors: scared frighten frightens frightened startle startled spook spooked jumpy
compare: difference different versus vs better compare compared comparison between prettier nicer rather or
meaning: mean means meaning meant definition explain stand stands term word
law: legal illegal law laws allowed banned forbidden licence license permit permitted prohibited police fine
marine: marine saltwater reef coral corals clownfish nemo dory seahorse seahorses sea ocean anemone tang starfish urchin
thanks: thanks thank thankyou cheers ta appreciated appreciate brilliant awesome amazing perfect great lovely star legend lifesaver helpful goodbye bye
hello: hello hi hey hiya howdy morning greetings
app: app page button click website site phone account save login delete undo enter setting settings edit rename export download menu screen
worry: worried worry worrying panic panicking anxious scared upset help urgent emergency desperate
work: work hours effort maintenance chore chores time hassle job jobs upkeep hobby commitment tasks task duties responsibility
move: move moving moved moves relocate transport shift carry lift carrying lifting house
wild: wild origin originally origins native natural country continent africa asia america amazon habitat comes found
like: like likes need needs want wants prefer prefers enjoy require requires happy
`;

const byWord = new Map<string, string[]>();
for (const line of SUBJECTS.trim().split("\n")) {
  const [subject, words] = line.split(": ");
  for (const word of new Set(words.split(" ").map(singular)))
    byWord.set(word, [...(byWord.get(word) ?? []), subject]);
}

const NONE: readonly string[] = [];

/** The subjects that a word belongs to, in the form in which names are matched ("fins" is "fin"). */
export const subjectsOf = (word: string): readonly string[] => byWord.get(word) ?? NONE;
