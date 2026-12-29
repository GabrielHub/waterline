/**
 * Words that ids are made of, most frequent first. Share codes store a word's position in this list, so the order
 * is part of the share format: words may be added at the end, but never moved, renamed or removed.
 * Ids that use other words still work. They are only a little longer.
 */
export const SHARE_WORDS: readonly string[] = `
tetra red barb rasbora blue cichlid betta dwarf black danio gourami green catfish shrimp cory
anubias pleco neon loach stone rotala tiger guppy leaf fish white african peacock shark golden
crypt moss java wendtii corydoras wood cherry sand fern rotundifolia silver glass ludwigia
snakehead banded zebra giant pearl hairgrass seiryu spotted rainbowfish gold water hygrophila
soil tail marble filter river snail pencilfish super harlequin rock nana aqua gravel leaves
congo yellow rosy goby platy cardinal hap large heater angelfish marbled orange goldfish brass a
b albino glowlight steel brown minnow bucephalandra molly hatchetfish plec bronze algae spider
study diamond bristlenose dragon fire cloud rainbow bacopa iron small tank bichir ram false oak
ob puffer eater electric mini barteri petite cabomba sword pogostemon root canister vallisneria
mahogany antique aged amazon glofish eel phantom bleeding emperor fin panda light driftwood
three food arowana long lemon koi apistogramma rummynose striped celestial clown spot
scissortail sailfin alternanthera duckweed plant shell lotus rod spines sprig knifefish
butterfly gar barred ghost skirt acara chinese ember pygmy siamese flying garra japanese lava
dollar concrete test c pine plaster brick leather eyed pink ruby bamboo lined badis heart eye
killifish moon paradise whiptail chocolate cobra nose crab purple leopard headstander penguin
shiner strawberry ctenopoma reineckii caroliniana cryptocoryne salvinia hornwort limnophila
monte carlo wisteria aragonite skin natural petrified kit rug finned bumblebee borneo sucker
redfin tailed copper coral ricefish flame devil platinum back sterbas bitterling medium walnut
var lungfish rubra blackline bloodfin line velvet redline tropheus medaka endler bean colombian
crayfish fox gangetic honey honeycomb lipstick loreto mexican redtail ammannia christmas parva
sagittaria polysperma myriophyllum stellatus floater quartz sandstone slate terracotta pump co2
dry fertiliser stand low spiralis stones intake outflow mossy carrara nero marquina verde
reclaimed herringbone parquet verdigris blackened limewash old damask wallpaper tan persian book
aponogeton banana bolbitis sprite frond whorl frog american asian bala kuhli jelly mouthbrooder
royal burmese texas convict croaking darter denison head giraffe emerald flagtail prochilodus
leaffish half combtail indian licorice longfin malawi pea phoenix rummy serpae snakeskin taiwan
tinfoil cork ceramic nano spiny crystal blood parrot hillstream grass lipped panchax rili hill
trout blueberry celebes chameleon checker cherryspot common compressiceps julie discus torpedo
flag eight upside down empress ice firemouth five porthole freshwater german eartheater vampire
mountain nosed indonesian swordtail tuxedo least lyretail nerite ornate snow south micro xingu
frogbit gracilis angustifolia aquatica egeria cuba lagarosiphon palustris repens marsilea
fluviatilis pellia bonsai lettuce hardwood cones basalt aquarium bark coconut almond limestone
pods holey tropica air chiller conditioner on internal planted sponge rimless travertine
terrazzo crispus narrow stem adonis pike turtle oscar alien amano cacatuoides apollo araguaia
arulius assamese atom axolotl balloon chromide lampeye leporinus barilioides beckfords bengal
bentosi albimarginata bellica burdigala channoides coccina edithae foerschi hendra livida
macrostoma mahachaiensis mandor miniopinna patoti persephone smaragdina stiktos tussyae uberis
bigspot myleus livebearer stingray helmet king otocinclus rose winged bellied dolphin mickey
mouse wagtail notho bolivian boomerang halfbeak shelldweller brilliant broken dot spike
bucktooth buenos aires point calico candy ceylon chilli high talking cigar coffee copes costas
costello crescent dadio daisys danionella cerebrum doctor dragonblood draped chain synodontis
elephant eurasian eyespot fairy fantastique female filament ant fireline fishnet bar flameback
spilota laser terror severum six jade slender hikari hockeystick hummingbird lake javanese
kissing kitty kosuati kyburz peppermint inle lambchop mackerel malaysian mangrove mascara melon
metal moenkhausia moonlight moustached narayan nego dagua sundadanio non odessa piaba pictus
chalceus polar pretty hatchet raccoon base hemiodus oranda redeye rusty savage sawbwa scarlet
semaphore senegal shubunkin silvertip silvery violet sparkling star sunset thick toucan veilfin
vietnamese x ray yellowfin yoyo one gel titanium budget diy pellets hang inline matten 38 76 uv
living room kitchen bedroom library loft conservatory sunroom cabin office hall modern
scandinavian d e f branch cave pot vase statue bridge castle amphora column temple ruin plate
background maple ash teak ebony linen aba agassizs alligator angel scalare lace s borellii
archerfish australian banjo bandit turquoise moor moscow saddle saddled bloody mary limia moori
flash carbon bluefin brichards kribensis carpintis cobalt ramshorn crowntail cuban cuckoo
splitfin elongatus dojo dumbo ear mosaic petricola oto maingano eureka sunfish network fancy
featherfin woodcat forktail four moray galaxy geophagus hovering mbuna stiphodon roseline
pufferfish corydora humpback humphead inca sleeper jaguar lizard rice jewel kohaku rubber lamp
distichodus island sunshine mottled sunkist polka pom sunburst snowball raphael tanganyikan
tangerine west andrao brownorum picta pugnax rutilans siamorientalis simplex unimaculata cane
clipper crossband cumings amber european everetts dario ring greater and jae moonspot noble
oblique ocellated panther pikehead quagga redhook robertsi samurai somphongs spanner splash
sunda tailspot ticto true volcano yoma crassicaulis pedicellata afzelii caladiifolia coffeefolia
glabra hastifolia heterophylla pinto azolla australis monnieri salzmannii brazilian pennywort
brownie kedagang wavy furcata creeping jenny didiplis diandra dotted downoi parvula densa najas
eichhornia diversifolia elodea canadensis erect fissidens nobilis glossostigma hc heteranthera
zosterifolia hydrocotyle japan compact corymbosa costata pinnatifida rosanervig siamensis 53b
cress trident windelov madagascariensis major aromatica hippuridoides sessiliflora lobelia
cardinalis arcuata glandulosa inclinata ovalis senegalensis marimo hirsuta minuta mayaca
micranthemum umbrosum murdannia keisak guyana mattogrossense tuberculatum parrots feather weed
persicaria sao paulo erectus octopus potamogeton gayi proserpinaca riccia hra indica macrandra
nanjenshan wallichii cucullata minima tea singapore spiky staurogyne stringy subwassertang
tonina utricularia graminifolia hyacinth watermeal waterwort weeping willow ada amazonia akadama
alder aluminium artificial plants beach beech blasting bogwood calcined clay caribsea eco
complete casuarina catappa cholla mix coated coloured collected conifer softwood skeleton
cosmetic crushed dirted potting dolomite epoxy putty fluval stratum galvanised glazed granite
grapevine guava gypsum alabaster mild jbl manado laterite lead weights magnolia manten manzanita
bearing mopani mulberry fine ocean pagoda peat play polyurethane foam pool printed plastic
pumice pvc resin ornament ryuoh seachem flourite seashells seed silicone sealant stainless glue
talawa growth substrate tufa uns controsoil set ammonia in liquid wafers vacuum lid led mid
magnet cleaner remineraliser gh 150 340 470 sump meter undergravel change chili male sterbai
boesemani comet blade patch tuft clump rosette cluster rhizome segment roots strands rusted
celadon glaze film engraving globe map window view milky culm
`
  .trim()
  .split(/\s+/);
