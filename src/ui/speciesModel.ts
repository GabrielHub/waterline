import type { Species } from "../data/schema";

/**
 * Which picture shows a species, and which 3D body it swims with. A page only shows an animal as itself or as one
 * it really looks like; the 3D tank has to put something in the water and borrows more freely.
 */

export interface SpeciesModel {
  /** Id inside public/assets/<folder>/ */
  asset: string;
  folder: "fish" | "critters";
  /** False when the asset shows a similar species. Captions have to say so. */
  exact: boolean;
  /** Common name of the animal the asset shows. */
  shows: string;
}

type Subject = Pick<
  Species,
  "id" | "name" | "scientific" | "aliases" | "group" | "bodyShape" | "kind" | "look"
>;

interface Asset {
  id: string;
  shows: string;
  scientific: string[];
  names: string[];
  group: Species["group"];
  shapes: Species["bodyShape"][];
  /** Average colour of the animal in the picture. */
  colour: string;
  pattern: Species["look"]["pattern"];
  /** The picture shows one strain, so sharing the scientific name is not enough for an exact match. */
  strain: boolean;
  folder: "fish" | "critters";
}

type Shape = Species["bodyShape"];
type Pattern = Species["look"]["pattern"];

const asset = (
  id: string,
  shows: string,
  scientific: string,
  group: Species["group"],
  shapes: Shape | Shape[],
  colour: string,
  pattern: Pattern,
  names = "",
  strain = false,
): Omit<Asset, "folder"> => ({
  id,
  shows,
  scientific: scientific.split("|").map(plain),
  names: [id.replaceAll("-", " "), shows, ...names.split("|")].filter(Boolean).map(plain),
  group,
  shapes: Array.isArray(shapes) ? shapes : [shapes],
  colour,
  pattern,
  strain,
});

/** Lower case words without accents or punctuation, so "Sterba's Corydoras" equals "sterbas-corydoras". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f'\u2019]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const SLIM: Shape[] = ["slender", "standard"];

/* These tables describe the pictures, not the species: care facts come from the knowledge base. */
const FISH = [
  asset(
    "neon-tetra",
    "neon tetra",
    "Paracheirodon innesi",
    "tetra",
    SLIM,
    "#3a7fb0",
    "neon-stripe",
  ),
  asset(
    "cardinal-tetra",
    "cardinal tetra",
    "Paracheirodon axelrodi",
    "tetra",
    SLIM,
    "#b3312f",
    "neon-stripe",
  ),
  asset(
    "rummynose-tetra",
    "rummynose tetra",
    "Hemigrammus rhodostomus|Hemigrammus bleheri|Petitella bleheri|Petitella rhodostoma",
    "tetra",
    SLIM,
    "#b9b6a6",
    "two-tone",
    "rummy nose tetra",
  ),
  asset("ember-tetra", "ember tetra", "Hyphessobrycon amandae", "tetra", SLIM, "#dd6a26", "plain"),
  asset(
    "black-skirt-tetra",
    "black skirt tetra",
    "Gymnocorymbus ternetzi",
    "tetra",
    ["deep", "standard"],
    "#4a4843",
    "two-tone",
    "black widow tetra|petticoat tetra",
    true,
  ),
  asset(
    "serpae-tetra",
    "serpae tetra",
    "Hyphessobrycon eques",
    "tetra",
    ["standard", "deep"],
    "#c4502d",
    "plain",
    "red minor tetra",
  ),
  asset(
    "congo-tetra",
    "Congo tetra",
    "Phenacogrammus interruptus",
    "tetra",
    ["standard", "deep"],
    "#8c93a5",
    "lateral-stripe",
  ),
  asset(
    "black-neon-tetra",
    "black neon tetra",
    "Hyphessobrycon herbertaxelrodi",
    "tetra",
    SLIM,
    "#4d5040",
    "lateral-stripe",
  ),
  asset(
    "glowlight-tetra",
    "glowlight tetra",
    "Hemigrammus erythrozonus",
    "tetra",
    SLIM,
    "#bf8f6c",
    "lateral-stripe",
  ),
  asset(
    "lemon-tetra",
    "lemon tetra",
    "Hyphessobrycon pulchripinnis",
    "tetra",
    ["standard", "deep"],
    "#c9bd32",
    "plain",
  ),
  asset(
    "bleeding-heart-tetra",
    "bleeding heart tetra",
    "Hyphessobrycon erythrostigma",
    "tetra",
    ["deep", "standard"],
    "#b08a72",
    "plain",
  ),
  asset(
    "harlequin-rasbora",
    "harlequin rasbora",
    "Trigonostigma heteromorpha",
    "rasbora",
    ["standard", "deep"],
    "#c4754a",
    "two-tone",
  ),
  asset(
    "chili-rasbora",
    "chili rasbora",
    "Boraras brigittae",
    "rasbora",
    SLIM,
    "#c4302a",
    "lateral-stripe",
    "mosquito rasbora",
  ),
  asset(
    "celestial-pearl-danio",
    "celestial pearl danio",
    "Danio margaritatus|Celestichthys margaritatus",
    "danio-minnow",
    SLIM,
    "#3c5270",
    "spots",
    "galaxy rasbora",
  ),
  asset(
    "zebra-danio",
    "zebra danio",
    "Danio rerio|Brachydanio rerio",
    "danio-minnow",
    "slender",
    "#5d6f94",
    "lateral-stripe",
    "zebrafish",
  ),
  asset(
    "giant-danio",
    "giant danio",
    "Devario malabaricus",
    "danio-minnow",
    "standard",
    "#798689",
    "lateral-stripe",
  ),
  asset(
    "white-cloud-minnow",
    "white cloud mountain minnow",
    "Tanichthys albonubes",
    "danio-minnow",
    SLIM,
    "#8f6a50",
    "lateral-stripe",
    "white cloud",
  ),
  asset(
    "scissortail-rasbora",
    "scissortail rasbora",
    "Rasbora trilineata",
    "rasbora",
    "slender",
    "#a5a89a",
    "lateral-stripe",
  ),
  asset(
    "tiger-barb",
    "tiger barb",
    "Puntigrus tetrazona|Puntius tetrazona",
    "barb",
    ["deep", "standard"],
    "#c08a3c",
    "vertical-bars",
    "sumatra barb",
  ),
  asset(
    "gold-barb",
    "gold barb",
    "Barbodes semifasciolatus|Puntius semifasciolatus",
    "barb",
    ["standard", "deep"],
    "#c2831e",
    "spots",
  ),
  asset(
    "cherry-barb",
    "cherry barb",
    "Puntius titteya|Rohanella titteya",
    "barb",
    SLIM,
    "#bd3a2c",
    "lateral-stripe",
  ),
  asset(
    "denison-barb",
    "Denison barb",
    "Sahyadria denisonii",
    "barb",
    ["slender", "standard"],
    "#a29a83",
    "lateral-stripe",
    "roseline shark|red line torpedo barb",
  ),
  asset(
    "rosy-barb",
    "rosy barb",
    "Pethia conchonius",
    "barb",
    ["standard", "deep"],
    "#cf5b43",
    "plain",
  ),
  asset(
    "red-tail-shark",
    "red tail shark",
    "Epalzeorhynchos bicolor",
    "algae-eater",
    SLIM,
    "#2c2828",
    "two-tone",
    "red tailed black shark|red tailed shark",
  ),
  asset(
    "rainbow-shark",
    "rainbow shark",
    "Epalzeorhynchos frenatum|Epalzeorhynchos frenatus",
    "algae-eater",
    ["slender", "standard"],
    "#86442d",
    "two-tone",
    "red finned shark",
  ),
  asset(
    "bala-shark",
    "bala shark",
    "Balantiocheilos melanopterus|Balantiocheilos melanopterum",
    "monster-fish",
    SLIM,
    "#b9bbb8",
    "two-tone",
    "silver shark",
  ),
  asset(
    "siamese-algae-eater",
    "Siamese algae eater",
    "Crossocheilus oblongus|Crossocheilus siamensis|Crossocheilus langei",
    "algae-eater",
    "slender",
    "#8f8a68",
    "lateral-stripe",
  ),
  asset(
    "chinese-algae-eater",
    "Chinese algae eater",
    "Gyrinocheilus aymonieri",
    "algae-eater",
    "slender",
    "#a68e64",
    "lateral-stripe",
  ),
  asset(
    "guppy",
    "fancy guppy",
    "Poecilia reticulata",
    "livebearer",
    ["slender", "standard"],
    "#6f86a8",
    "mottled",
    "guppy",
    true,
  ),
  asset(
    "endler",
    "Endler's livebearer",
    "Poecilia wingei",
    "livebearer",
    "slender",
    "#a7a04a",
    "mottled",
    "endlers livebearer|endler guppy",
  ),
  asset(
    "platy",
    "red wagtail platy",
    "Xiphophorus maculatus",
    "livebearer",
    ["standard", "stocky"],
    "#c93f22",
    "two-tone",
    "platy|red wagtail platy",
    true,
  ),
  asset(
    "swordtail",
    "green swordtail",
    "Xiphophorus hellerii|Xiphophorus helleri",
    "livebearer",
    ["slender", "standard"],
    "#7e8f45",
    "lateral-stripe",
    "swordtail",
    true,
  ),
  asset(
    "black-molly",
    "black molly",
    "Poecilia sphenops",
    "livebearer",
    ["standard", "stocky"],
    "#232222",
    "plain",
    "molly",
    true,
  ),
  asset(
    "sailfin-molly",
    "sailfin molly",
    "Poecilia latipinna|Poecilia velifera",
    "livebearer",
    ["standard", "stocky"],
    "#9aa083",
    "spots",
  ),
  asset(
    "betta-male",
    "male halfmoon betta",
    "Betta splendens",
    "betta",
    ["standard", "slender"],
    "#7a3560",
    "two-tone",
    "betta|halfmoon betta|siamese fighting fish|male betta",
    true,
  ),
  asset(
    "betta-female",
    "female betta",
    "Betta splendens",
    "betta",
    ["standard", "slender"],
    "#46908c",
    "two-tone",
    "plakat betta",
    true,
  ),
  asset(
    "dwarf-gourami",
    "dwarf gourami",
    "Trichogaster lalius|Colisa lalia",
    "gourami",
    ["deep", "standard"],
    "#7d8a83",
    "vertical-bars",
  ),
  asset(
    "honey-gourami",
    "honey gourami",
    "Trichogaster chuna|Colisa chuna",
    "gourami",
    ["deep", "standard"],
    "#d98626",
    "plain",
  ),
  asset(
    "pearl-gourami",
    "pearl gourami",
    "Trichopodus leerii|Trichogaster leerii",
    "gourami",
    ["deep", "standard"],
    "#a78a72",
    "spots",
  ),
  asset(
    "blue-gourami",
    "three spot gourami",
    "Trichopodus trichopterus|Trichogaster trichopterus",
    "gourami",
    ["deep", "standard"],
    "#79a6c4",
    "marbled",
    "blue gourami|opaline gourami",
  ),
  asset(
    "angelfish",
    "silver angelfish",
    "Pterophyllum scalare",
    "angelfish-discus",
    "deep",
    "#a7a39b",
    "vertical-bars",
    "angelfish|freshwater angelfish",
  ),
  asset(
    "angelfish-koi",
    "koi angelfish",
    "Pterophyllum scalare",
    "angelfish-discus",
    "deep",
    "#c5a68f",
    "marbled",
    "",
    true,
  ),
  asset(
    "discus",
    "discus",
    "Symphysodon aequifasciatus|Symphysodon haraldi|Symphysodon tarzoo",
    "angelfish-discus",
    "deep",
    "#8f7d62",
    "vertical-bars",
  ),
  asset(
    "german-blue-ram",
    "German blue ram",
    "Mikrogeophagus ramirezi",
    "dwarf-cichlid",
    ["standard", "deep", "stocky"],
    "#8d8f86",
    "spots",
    "ram cichlid|ramirezi|german ram",
  ),
  asset(
    "bolivian-ram",
    "Bolivian ram",
    "Mikrogeophagus altispinosus",
    "dwarf-cichlid",
    ["standard", "deep", "stocky"],
    "#b79a5c",
    "spots",
  ),
  asset(
    "apistogramma-cacatuoides",
    "cockatoo dwarf cichlid",
    "Apistogramma cacatuoides",
    "dwarf-cichlid",
    ["standard", "slender", "stocky"],
    "#b3813c",
    "lateral-stripe",
    "cockatoo cichlid|cacatuoides",
  ),
  asset(
    "kribensis",
    "kribensis",
    "Pelvicachromis pulcher",
    "other-african-cichlid",
    ["standard", "slender", "stocky"],
    "#8c6a5e",
    "lateral-stripe",
    "krib|rainbow krib",
  ),
  asset(
    "electric-yellow-cichlid",
    "electric yellow cichlid",
    "Labidochromis caeruleus",
    "malawi-cichlid",
    ["standard", "stocky"],
    "#e0bf22",
    "plain",
    "yellow lab|electric yellow lab",
  ),
  asset(
    "demasoni",
    "demasoni cichlid",
    "Chindongo demasoni|Pseudotropheus demasoni",
    "malawi-cichlid",
    ["standard", "stocky"],
    "#2f4d94",
    "vertical-bars",
  ),
  asset(
    "peacock-cichlid",
    "peacock cichlid",
    "Aulonocara stuartgranti|Aulonocara nyassae",
    "malawi-cichlid",
    ["standard", "stocky"],
    "#3d4b96",
    "two-tone",
  ),
  asset(
    "frontosa",
    "frontosa",
    "Cyphotilapia frontosa|Cyphotilapia gibberosa",
    "tanganyika-cichlid",
    ["deep", "stocky", "standard"],
    "#7185a6",
    "vertical-bars",
  ),
  asset(
    "oscar",
    "tiger oscar",
    "Astronotus ocellatus",
    "american-cichlid",
    ["stocky", "deep", "standard"],
    "#5a4632",
    "marbled",
    "oscar",
  ),
  asset(
    "convict-cichlid",
    "convict cichlid",
    "Amatitlania nigrofasciata",
    "american-cichlid",
    ["standard", "stocky", "deep"],
    "#6f7680",
    "vertical-bars",
  ),
  asset(
    "electric-blue-acara",
    "electric blue acara",
    "Andinoacara pulcher",
    "american-cichlid",
    ["standard", "stocky", "deep"],
    "#4e9dc0",
    "plain",
    "",
    true,
  ),
  asset(
    "firemouth-cichlid",
    "firemouth cichlid",
    "Thorichthys meeki",
    "american-cichlid",
    ["standard", "stocky", "deep"],
    "#9a7463",
    "spots",
  ),
  asset(
    "blood-parrot-cichlid",
    "blood parrot cichlid",
    "Amphilophus hybrid",
    "american-cichlid",
    "deep",
    "#dc4818",
    "plain",
  ),
  asset(
    "severum",
    "gold severum",
    "Heros efasciatus|Heros severus",
    "american-cichlid",
    ["deep", "stocky"],
    "#d3932e",
    "spots",
    "severum|golden severum",
    true,
  ),
  asset(
    "bronze-cory",
    "bronze corydoras",
    "Corydoras aeneus|Osteogaster aeneus|Osteogaster aenea",
    "corydoras",
    ["stocky", "standard"],
    "#80745a",
    "plain",
    "bronze cory",
  ),
  asset(
    "panda-cory",
    "panda corydoras",
    "Corydoras panda|Hoplisoma panda",
    "corydoras",
    ["stocky", "standard"],
    "#c4a795",
    "two-tone",
    "panda cory",
  ),
  asset(
    "sterbai-cory",
    "Sterba's corydoras",
    "Corydoras sterbai|Hoplisoma sterbai",
    "corydoras",
    ["stocky", "standard"],
    "#5e5247",
    "spots",
    "sterbai corydoras|sterbas cory",
  ),
  asset(
    "pygmy-cory",
    "pygmy corydoras",
    "Corydoras pygmaeus|Hoplisoma pygmaeum|Hoplisoma pygmaeus",
    "corydoras",
    ["stocky", "standard", "slender"],
    "#a39f92",
    "lateral-stripe",
    "pygmy cory",
  ),
  asset(
    "pepper-corydoras",
    "peppered corydoras",
    "Corydoras paleatus|Hoplisoma paleatum",
    "corydoras",
    ["stocky", "standard"],
    "#797059",
    "mottled",
    "peppered cory",
  ),
  asset(
    "bristlenose-pleco",
    "bristlenose pleco",
    "Ancistrus cirrhosus",
    "pleco",
    ["flat", "stocky"],
    "#54432f",
    "spots",
    "bushynose pleco",
  ),
  asset(
    "common-pleco",
    "sailfin pleco",
    "Pterygoplichthys pardalis|Pterygoplichthys gibbiceps|Hypostomus plecostomus",
    "pleco",
    ["flat", "stocky"],
    "#7a6a4d",
    "mottled",
    "common pleco|leopard pleco",
  ),
  asset(
    "zebra-pleco",
    "zebra pleco",
    "Hypancistrus zebra",
    "pleco",
    ["flat", "stocky"],
    "#8d8d8d",
    "vertical-bars",
    "l046|imperial zebra pleco",
  ),
  asset(
    "otocinclus",
    "otocinclus",
    "Otocinclus vittatus|Otocinclus affinis|Otocinclus macrospilus|Otocinclus vestitus",
    "algae-eater",
    ["slender", "flat"],
    "#97876a",
    "lateral-stripe",
    "otocinclus catfish|dwarf otocinclus",
  ),
  asset(
    "upside-down-catfish",
    "upside-down catfish",
    "Synodontis nigriventris",
    "small-catfish",
    ["stocky", "standard"],
    "#6b543b",
    "mottled",
  ),
  asset(
    "pictus-catfish",
    "pictus catfish",
    "Pimelodus pictus",
    "small-catfish",
    ["slender", "standard"],
    "#aaa79e",
    "spots",
  ),
  asset(
    "glass-catfish",
    "glass catfish",
    "Kryptopterus vitreolus|Kryptopterus bicirrhis",
    "small-catfish",
    ["slender", "standard"],
    "#a9a5a1",
    "translucent",
    "ghost catfish",
  ),
  asset(
    "clown-loach",
    "clown loach",
    "Chromobotia macracanthus",
    "loach",
    ["standard", "stocky"],
    "#b8672a",
    "vertical-bars",
  ),
  asset(
    "kuhli-loach",
    "kuhli loach",
    "Pangio kuhlii|Pangio semicincta",
    "loach",
    "eel",
    "#8c5740",
    "vertical-bars",
    "coolie loach",
  ),
  asset(
    "dojo-loach",
    "dojo loach",
    "Misgurnus anguillicaudatus",
    "loach",
    "eel",
    "#9b7c51",
    "mottled",
    "weather loach",
  ),
  asset(
    "yoyo-loach",
    "yoyo loach",
    "Botia almorhae|Botia lohachata",
    "loach",
    ["standard", "slender", "stocky"],
    "#8d8672",
    "mottled",
    "pakistani loach",
  ),
  asset(
    "boesemani-rainbowfish",
    "Boeseman's rainbowfish",
    "Melanotaenia boesemani",
    "rainbowfish",
    ["deep", "standard"],
    "#a48a5e",
    "two-tone",
    "boesemani rainbow",
  ),
  asset(
    "dwarf-neon-rainbowfish",
    "dwarf neon rainbowfish",
    "Melanotaenia praecox",
    "rainbowfish",
    ["standard", "deep"],
    "#6b8bb5",
    "plain",
    "neon rainbowfish|praecox rainbowfish",
  ),
  asset(
    "lyretail-killifish",
    "lyretail killifish",
    "Aphyosemion australe",
    "killifish",
    ["slender", "standard"],
    "#a5683c",
    "spots",
    "cape lopez lyretail",
  ),
  asset(
    "pea-puffer",
    "pea puffer",
    "Carinotetraodon travancoricus",
    "puffer",
    ["stocky", "standard"],
    "#8d8a3b",
    "spots",
    "dwarf puffer",
  ),
  asset(
    "goldfish-comet",
    "comet goldfish",
    "Carassius auratus",
    "goldfish-koi",
    ["standard", "deep"],
    "#d8752a",
    "plain",
    "common goldfish",
    true,
  ),
  asset(
    "goldfish-oranda",
    "oranda goldfish",
    "Carassius auratus",
    "goldfish-koi",
    "stocky",
    "#d9a48c",
    "two-tone",
    "oranda|red cap oranda",
    true,
  ),
  asset(
    "goldfish-shubunkin",
    "shubunkin goldfish",
    "Carassius auratus",
    "goldfish-koi",
    ["standard", "deep"],
    "#96867f",
    "mottled",
    "shubunkin",
    true,
  ),
  asset(
    "fantail-goldfish",
    "fantail goldfish",
    "Carassius auratus",
    "goldfish-koi",
    ["deep", "stocky"],
    "#d1855f",
    "two-tone",
    "ryukin goldfish",
    true,
  ),
  asset(
    "lionhead-goldfish",
    "lionhead goldfish",
    "Carassius auratus",
    "goldfish-koi",
    ["stocky", "deep"],
    "#d74f19",
    "plain",
    "ranchu goldfish",
    true,
  ),
  asset(
    "black-moor",
    "black moor goldfish",
    "Carassius auratus",
    "goldfish-koi",
    ["deep", "stocky"],
    "#292220",
    "plain",
    "telescope goldfish",
    true,
  ),
  asset(
    "koi",
    "kohaku koi",
    "Cyprinus rubrofuscus|Cyprinus carpio",
    "goldfish-koi",
    ["standard", "slender"],
    "#d5a894",
    "mottled",
    "koi|koi carp",
    true,
  ),
  asset(
    "black-ghost-knifefish",
    "black ghost knifefish",
    "Apteronotus albifrons",
    "oddball",
    ["eel", "slender"],
    "#1f1d1e",
    "plain",
  ),
  asset(
    "silver-arowana",
    "silver arowana",
    "Osteoglossum bicirrhosum",
    "monster-fish",
    ["slender", "eel"],
    "#a9aaa0",
    "plain",
  ),
  asset(
    "marbled-hatchetfish",
    "marbled hatchetfish",
    "Carnegiella strigata",
    "pencilfish-hatchetfish",
    ["deep", "standard"],
    "#857a62",
    "marbled",
  ),
  asset(
    "silver-dollar",
    "silver dollar",
    "Metynnis argenteus|Metynnis hypsauchen",
    "oddball",
    "deep",
    "#b7b7b1",
    "plain",
  ),
  asset(
    "fire-eel",
    "fire eel",
    "Mastacembelus erythrotaenia",
    "monster-fish",
    "eel",
    "#5d463e",
    "spots",
  ),
  asset(
    "senegal-bichir",
    "Senegal bichir",
    "Polypterus senegalus",
    "oddball",
    ["slender", "eel"],
    "#8c8a74",
    "plain",
  ),
  asset(
    "dwarf-snakehead",
    "dwarf snakehead",
    "Channa gachua",
    "oddball",
    ["eel", "slender"],
    "#696c63",
    "plain",
  ),
  asset(
    "spotted-gar",
    "spotted gar",
    "Lepisosteus oculatus",
    "monster-fish",
    "slender",
    "#7f7a62",
    "spots",
  ),
  asset(
    "redtail-catfish",
    "redtail catfish",
    "Phractocephalus hemioliopterus",
    "large-catfish",
    ["stocky", "slender"],
    "#9e8879",
    "two-tone",
  ),
];

const CRITTERS = [
  asset(
    "cherry-shrimp",
    "red cherry shrimp",
    "Neocaridina davidi",
    "shrimp",
    "invert",
    "#b8241f",
    "plain",
    "cherry shrimp|red cherry shrimp",
    true,
  ),
  asset(
    "blue-velvet-shrimp",
    "blue velvet shrimp",
    "Neocaridina davidi",
    "shrimp",
    "invert",
    "#2c539c",
    "plain",
    "blue dream shrimp",
    true,
  ),
  asset(
    "amano-shrimp",
    "Amano shrimp",
    "Caridina multidentata|Caridina japonica",
    "shrimp",
    "invert",
    "#9c917e",
    "translucent",
    "japanese algae shrimp",
  ),
  asset(
    "crystal-red-shrimp",
    "crystal red shrimp",
    "Caridina cantonensis|Caridina logemanni",
    "shrimp",
    "invert",
    "#c9706a",
    "vertical-bars",
    "red bee shrimp",
    true,
  ),
  asset(
    "mystery-snail",
    "mystery snail",
    "Pomacea diffusa|Pomacea bridgesii",
    "snail",
    "invert",
    "#c39a4c",
    "plain",
    "apple snail",
  ),
  asset(
    "nerite-snail",
    "zebra nerite snail",
    "Vittina natalensis|Neritina natalensis",
    "snail",
    "invert",
    "#8f7237",
    "vertical-bars",
    "nerite snail|zebra nerite",
  ),
  asset(
    "ramshorn-snail",
    "ramshorn snail",
    "Planorbella duryi",
    "snail",
    "invert",
    "#8e4a35",
    "plain",
  ),
  asset(
    "assassin-snail",
    "assassin snail",
    "Anentome helena|Clea helena",
    "snail",
    "invert",
    "#96702f",
    "vertical-bars",
  ),
  asset(
    "vampire-crab",
    "vampire crab",
    "Geosesarma dennerle",
    "crab",
    "invert",
    "#5a4a62",
    "two-tone",
  ),
  asset(
    "electric-blue-crayfish",
    "electric blue crayfish",
    "Procambarus alleni",
    "crayfish",
    "invert",
    "#2a5cab",
    "plain",
  ),
  asset(
    "african-dwarf-frog",
    "African dwarf frog",
    "Hymenochirus boettgeri",
    "amphibian",
    "stocky",
    "#7d6f55",
    "spots",
  ),
  asset(
    "axolotl",
    "leucistic axolotl",
    "Ambystoma mexicanum",
    "amphibian",
    ["standard", "slender"],
    "#e6c4bd",
    "plain",
    "axolotl",
  ),
  asset(
    "chinese-fire-belly-newt",
    "Chinese fire belly newt",
    "Hypselotriton orientalis|Cynops orientalis",
    "amphibian",
    "slender",
    "#2c2826",
    "two-tone",
  ),
  asset(
    "musk-turtle",
    "common musk turtle",
    "Sternotherus odoratus",
    "turtle",
    "stocky",
    "#453d31",
    "lateral-stripe",
  ),
  asset(
    "red-eared-slider",
    "red-eared slider",
    "Trachemys scripta",
    "turtle",
    "stocky",
    "#55603a",
    "lateral-stripe",
  ),
  asset(
    "motoro-stingray",
    "motoro stingray",
    "Potamotrygon motoro",
    "ray",
    "flat",
    "#715c3f",
    "spots",
  ),
  asset("asian-clam", "Asian clam", "Corbicula fluminea", "clam", "invert", "#7a6632", "plain"),
];

/**
 * Animals without a picture of their own that look like one that has: compared side by side, with body, pattern
 * and main colour the same. Everything else is engraved in its own shape and colours, even within a genus.
 */
export const LOOKS_LIKE: Record<string, string> = {
  "altum-angelfish": "angelfish",
  "false-rummynose": "rummynose-tetra",
  "false-upside-down-catfish": "upside-down-catfish",
  "florida-gar": "spotted-gar",
  "flying-fox": "siamese-algae-eater",
  "giant-kuhli-loach": "kuhli-loach",
  "long-nosed-angelfish": "angelfish",
  "red-crystal-shrimp": "crystal-red-shrimp",
  "red-shoulder-peacock": "peacock-cichlid",
  "vietnamese-white-cloud": "white-cloud-minnow",
};

/**
 * Bodies for the 3D tank where shape, colours and genus mislead. Snails share one body shape in the knowledge base,
 * but a tall spire is nothing like a round shell. The egg-shaped goldfish swim with two tail fins, tench with one.
 */
const BUILT_AS: Record<string, string> = {
  "brotia-pagodula-snail": "assassin-snail",
  "chopstick-snail": "assassin-snail",
  "great-pond-snail": "assassin-snail",
  "lava-snail": "assassin-snail",
  "malaysian-trumpet-snail": "assassin-snail",
  "rabbit-snail": "assassin-snail",
  "colombian-giant-ramshorn-snail": "ramshorn-snail",
  "picta-swamp-guppy": "endler",
  "celestial-eye-goldfish": "fantail-goldfish",
  "pearlscale-goldfish": "fantail-goldfish",
  "veiltail-goldfish": "fantail-goldfish",
  "golden-tench": "goldfish-comet",
  "orange-zebra-otocinclus": "otocinclus",
  "rosy-red-minnow": "white-cloud-minnow",
};

/** Bodies of a build or colouring that nobody else has: only the same species swims with them. */
const ONE_OF_A_KIND: ReadonlySet<string> = new Set([
  "black-moor",
  "blood-parrot-cichlid",
  "lionhead-goldfish",
  "rainbow-shark",
]);

export const ASSETS: readonly Asset[] = [
  ...FISH.map((a): Asset => ({ ...a, folder: "fish" })),
  ...CRITTERS.map((a): Asset => ({ ...a, folder: "critters" })),
];

const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));

/** 0 identical .. about 1 opposite. */
function colourDistance(a: string, b: string): number {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 441;
}

/** Average of the two colours a species is described with: closer to a picture's overall colour than either. */
function overall(look: Species["look"]): string {
  const [a, b] = [rgb(look.primary), rgb(look.secondary)];
  return `#${a
    .map((v, i) =>
      Math.round(v * 0.65 + b[i] * 0.35)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const result = (found: Asset, exact: boolean): SpeciesModel => ({
  asset: found.id,
  folder: found.folder,
  exact,
  shows: found.shows,
});

/** How different an animal looks from the one in a picture: 0 the same colours and pattern .. about 1. */
function difference(species: Subject, a: Asset): number {
  return (
    colourDistance(overall(species.look), a.colour) +
    (a.pattern === species.look.pattern ? 0 : 0.18) +
    Math.max(0, a.shapes.indexOf(species.bodyShape)) * 0.05
  );
}

const genusOf = (scientific: string): string => plain(scientific).split(" ")[0];
const isSameGenus = (species: Subject, a: Asset): boolean =>
  a.scientific.some((name) => genusOf(name) === genusOf(species.scientific));

const isSameSpecies = (species: Subject, a: Asset): boolean =>
  a.scientific.includes(plain(species.scientific).split(" ").slice(0, 2).join(" "));

/** Animals of one genus are built alike, so between two pictures about as close in colour, kinship decides. */
const KINSHIP = 0.15;

function closest(species: Subject, candidates: readonly Asset[]): Asset | undefined {
  const rank = (a: Asset): number =>
    difference(species, a) - (isSameGenus(species, a) ? KINSHIP : 0);
  return candidates
    .filter((a) => !ONE_OF_A_KIND.has(a.id) || isSameSpecies(species, a))
    .reduce<Asset | undefined>((best, a) => (best && rank(best) <= rank(a) ? best : a), undefined);
}

/** Beyond this the body of a relative from another group may do as well. */
const ALIKE = 0.32;
/** Groups held together by size or habit, not by looks: a gar is no arowana. */
const MIXED: ReadonlySet<Species["group"]> = new Set([
  "monster-fish",
  "oddball",
  "large-catfish",
  "crab",
]);

/**
 * "koi" names the koi angelfish; "red" alone does not name the red wagtail platy. Words that every strain of the
 * species shares say nothing: a ranchu goldfish is no comet because both are goldfish.
 */
function namesStrain(name: string, variety: string, shared: ReadonlySet<string>): boolean {
  const telling = (text: string) => text.split(" ").filter((word) => !shared.has(word));
  const words = telling(name);
  const said = telling(variety);
  const matched = said.filter((word) => words.includes(word));
  return (
    matched.length > 0 && words.length - matched.length <= 1 && said.length - matched.length <= 1
  );
}

/** Words in the names of all pictures of a species that has more than one. */
function sharedWords(family: readonly Asset[]): ReadonlySet<string> {
  if (family.length < 2) return new Set();
  const [first, ...others] = family.map((a) => new Set(a.names.flatMap((name) => name.split(" "))));
  return new Set([...first].filter((word) => others.every((words) => words.has(word))));
}

/** All assets that show the same species, whatever the strain. */
const familyOf = (species: Subject): Asset[] => ASSETS.filter((a) => isSameSpecies(species, a));

/** The asset that shows this very animal, and the kept strain where there is one of it. */
function ownAsset(species: Subject, variety?: string): Asset | undefined {
  const family = familyOf(species);
  const shared = sharedWords(family);
  const kept =
    variety &&
    family.find(
      (a) => a.strain && a.names.some((name) => namesStrain(name, plain(variety), shared)),
    );
  if (kept) return kept;
  const names = new Set([species.id, species.name].map(plain));
  const aliases = new Set(species.aliases.map(plain));
  return (
    ASSETS.find((a) => a.id === species.id) ??
    ASSETS.find((a) => a.names.some((n) => names.has(n))) ??
    family.find((a) => !a.strain) ??
    ASSETS.find(
      (a) => a.group === species.group && !a.strain && a.names.some((n) => aliases.has(n)),
    )
  );
}

const models = new WeakMap<Subject, Map<string, SpeciesModel | null>>();

/**
 * The picture of an animal: its own when there is one, else that of a relative it cannot be told apart from at a
 * glance, else null for an engraving. Pass the kept variety to get, for example, a koi angelfish.
 */
export function modelFor(species: Subject, variety = ""): SpeciesModel | null {
  const known = models.get(species) ?? new Map<string, SpeciesModel | null>();
  models.set(species, known);
  const before = known.get(variety);
  if (before !== undefined) return before;
  const own = ownAsset(species, variety);
  const like = own ?? ASSETS.find((a) => a.id === LOOKS_LIKE[species.id]);
  const model = like ? result(like, like === own) : null;
  known.set(variety, model);
  return model;
}

/** The nearest relative of the same group and build in the 3D tank, by colours, pattern and genus. */
function kinOf(species: Subject): Asset | undefined {
  const kin = ASSETS.filter((a) => a.group === species.group);
  const built = kin.find((a) => a.id === BUILT_AS[species.id]);
  if (built) return built;
  const family = familyOf(species);
  if (family.length) return closest(species, family);
  const similar = closest(
    species,
    MIXED.has(species.group)
      ? ASSETS.filter((a) => isSameGenus(species, a))
      : kin.filter((a) => a.shapes.includes(species.bodyShape) || isSameGenus(species, a)),
  );
  return similar && difference(species, similar) <= ALIKE ? similar : undefined;
}

/** Groups built alike, nearest first, for animals whose own group has no model of their shape. */
const RELATED: Partial<Record<Species["group"], Species["group"][]>> = {
  "american-cichlid": ["malawi-cichlid", "dwarf-cichlid"],
  "asian-cichlid": ["american-cichlid"],
  "danio-minnow": ["rasbora", "barb"],
  goby: ["algae-eater", "loach", "corydoras"],
  gourami: ["betta", "barb"],
  killifish: ["rasbora", "livebearer", "dwarf-cichlid"],
  "large-catfish": ["small-catfish", "loach", "pleco"],
  livebearer: ["barb", "tetra"],
  loach: ["algae-eater", "pleco"],
  "malawi-cichlid": ["dwarf-cichlid"],
  "monster-fish": ["oddball", "barb"],
  oddball: ["loach", "american-cichlid", "pleco"],
  "pencilfish-hatchetfish": ["rasbora", "tetra"],
  pleco: ["algae-eater", "small-catfish"],
  "small-catfish": ["pleco", "loach"],
  "tanganyika-cichlid": ["dwarf-cichlid", "malawi-cichlid"],
};

/** Long and odd bodies, by genus: their groups in the library say little about their build. */
const BUILT_LIKE = new Map(
  Object.entries({
    "fire-eel": "mastacembelus macrognathus gymnothorax pillaia heteropneustes",
    "black-ghost-knifefish":
      "apteronotus eigenmannia gymnotus electrophorus gymnarchus notopterus xenomystus chitala",
    "senegal-bichir": "polypterus erpetoichthys protopterus lepidosiren neoceratodus",
    "dwarf-snakehead": "channa parachanna amia hoplias erythrinus clarias giuris",
    "spotted-gar":
      "lepisosteus atractosteus ctenolucius hepsetus luciocephalus xenentodon acestrorhynchus acipenser",
    "silver-arowana": "osteoglossum scleropages heterotis arapaima",
    "silver-dollar": "metynnis myloplus colossoma piaractus pygocentrus serrasalmus",
    "upside-down-catfish": "synodontis microsynodontis",
    "musk-turtle": "sternotherus pelusios",
    "redtail-catfish":
      "phractocephalus hemibagrus leiarius ictalurus auchenoglanis malapterurus oxydoras megalodoras",
  }).flatMap(([id, genera]) => genera.split(" ").map((genus) => [genus, id] as const)),
);

/**
 * The body an animal swims with in the 3D tank, where leaving it out would be worse than showing a relative.
 * Null only for animals nothing here resembles: they are not drawn.
 */
export function bodyFor(species: Subject, variety?: string): SpeciesModel | null {
  const own = modelFor(species, variety);
  if (own) return own;
  const near = kinOf(species);
  if (near) return result(near, false);
  const { group, bodyShape } = species;
  const id = BUILT_LIKE.get(plain(species.scientific).split(" ")[0]);
  const alike = id && ASSETS.find((a) => a.id === id);
  if (alike) return result(alike, false);
  const related = (RELATED[group] ?? []).map((g) => ASSETS.filter((a) => a.group === g));
  const kin = ASSETS.filter((a) => a.group === group);
  const pools = [
    kin.filter((a) => a.shapes.includes(bodyShape) || isSameGenus(species, a)),
    ...related.map((pool) => pool.filter((a) => a.shapes.includes(bodyShape))),
    kin,
    ...related,
  ];
  const found = closest(species, pools.find((pool) => pool.length) ?? []);
  return found ? result(found, false) : null;
}
