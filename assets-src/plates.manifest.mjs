// Reference plates used as texture sources by the Blender asset builders.
const F = (id, sci, note, extra = "") => ({ id, kind: "fish", size: "1536x1024 landscape", prompt:
`Photorealistic scientific specimen photograph of a single live adult ${sci} (${note}). Exact lateral, orthographic side view facing LEFT, body axis perfectly horizontal, mouth closed. Every median fin (dorsal, anal, caudal, adipose if the species has one) fully spread and unobstructed; pelvic fins visible below the belly. The pectoral fins are pressed flat and invisible, so the flank behind the gill cover is completely unobstructed. ${extra} Anatomically accurate proportions and fin positions for the species, true living colour, razor-sharp individual scales and fin rays. Perfectly flat, soft, shadowless diffuse light with no hot specular highlights and no baked shading. Isolated on a perfectly uniform solid neutral mid-grey background (#808080), no shadow, no water, no text, no other objects. The whole fish is inside the frame with a small margin and fills about 90% of the frame width (or height if tall).` });
const P = (id, what, size = "1024x1536 portrait") => ({ id, kind: "plants", size, prompt:
`Photorealistic botanical macro scan: ${what}. Orthographic flat view, razor-sharp venation, true living colour, slight natural imperfections, flat shadowless diffuse light with no specular glare. Isolated on a perfectly uniform solid pure black background (#000000), no shadow, no water, no text, nothing else in frame. The subject is entirely inside the frame and fills about 92% of the frame height.` });
const M = (id, what) => ({ id, kind: "materials", size: "1024x1024 square", prompt:
`Seamless tileable PBR albedo texture scan, straight-on orthographic macro photograph of ${what}. Fills the entire frame edge to edge with uniform density and no focal point, repeats seamlessly in both directions, completely flat shadowless cross-polarised light, no specular highlights, no vignette, no perspective, no text, photorealistic, extremely detailed.` });

// Critters: C = lateral specimen (shrimp), CS = seamless skin or shell surface.
const C = (id, what) => ({ id, kind: "critters", size: "1536x1024 landscape", prompt:
`Photorealistic scientific macro specimen photograph of a single live adult ${what}. Exact lateral, orthographic side view facing LEFT. The body is stretched out almost straight and horizontal, carapace and all six abdomen segments fully visible and unobstructed, tail fan slightly spread, legs folded below the body, antennae swept away from the body so that nothing crosses the shell. True living colour, natural pigment cells, fine chromatophore speckling, slightly translucent shell with the internal organs faintly visible. Perfectly flat, soft, shadowless diffuse light with no hot specular highlights. Razor sharp. Isolated on a perfectly uniform solid neutral mid-grey background (#808080), no shadow, no water, no text, no other objects. The whole animal is inside the frame and the body fills about 85% of the frame width.` });
const CS = (id, what) => ({ id, kind: "critters", size: "1024x1024 square", prompt:
`Seamless tileable PBR albedo texture scan, straight-on orthographic macro photograph of ${what}. Only the surface itself, fills the entire frame edge to edge with uniform density and no focal point, no animal outline, no eyes or limbs, repeats seamlessly in both directions, completely flat shadowless cross-polarised light, no specular highlights, no vignette, no perspective, no text, photorealistic, extremely detailed.` });

export const PLATES = [
  // Fish ---------------------------------------------------------------
  F("neon-tetra","Paracheirodon innesi","neon tetra, blue stripe to the adipose fin, red only on the rear half"),
  F("cardinal-tetra","Paracheirodon axelrodi","cardinal tetra, red runs the full length under the blue stripe"),
  F("rummynose-tetra","Hemigrammus rhodostomus","rummynose tetra, red head, black and white striped tail"),
  F("ember-tetra","Hyphessobrycon amandae","ember tetra, glowing orange"),
  F("black-skirt-tetra","Gymnocorymbus ternetzi","black skirt tetra, deep body, black rear with big anal fin"),
  F("serpae-tetra","Hyphessobrycon eques","serpae tetra, blood red with black comma mark"),
  F("congo-tetra","Phenacogrammus interruptus","male congo tetra, iridescent blue, gold and red bands, long ragged fins"),
  F("black-neon-tetra","Hyphessobrycon herbertaxelrodi","black neon tetra, pale green stripe over a velvet black band"),
  F("glowlight-tetra","Hemigrammus erythrozonus","glowlight tetra, translucent with a glowing orange line"),
  F("lemon-tetra","Hyphessobrycon pulchripinnis","lemon tetra, translucent yellow with black edged fins"),
  F("bleeding-heart-tetra","Hyphessobrycon erythrostigma","bleeding heart tetra, red heart spot, tall dorsal"),
  F("harlequin-rasbora","Trigonostigma heteromorpha","harlequin rasbora, copper with black triangle"),
  F("chili-rasbora","Boraras brigittae","chili rasbora, tiny, deep red with a dark stripe"),
  F("celestial-pearl-danio","Danio margaritatus","celestial pearl danio, dark blue with pearly dots and orange barred fins"),
  F("zebra-danio","Danio rerio","zebra danio, blue and gold horizontal stripes"),
  F("white-cloud-minnow","Tanichthys albonubes","white cloud mountain minnow, red fins, gold line"),
  F("scissortail-rasbora","Rasbora trilineata","scissortail rasbora, silver, black and white forked tail"),
  F("tiger-barb","Puntigrus tetrazona","tiger barb, gold with four black bars, red fins"),
  F("cherry-barb","Puntius titteya","male cherry barb, deep cherry red with a dark lateral band"),
  F("denison-barb","Sahyadria denisonii","denison barb, red line over black line, yellow and black tail tips"),
  F("rosy-barb","Pethia conchonius","male rosy barb, rosy red with large reflective scales"),
  F("red-tail-shark","Epalzeorhynchos bicolor","red tail black shark, velvet black body, red tail"),
  F("bala-shark","Balantiocheilos melanopterus","bala shark, polished silver, black edged fins"),
  F("siamese-algae-eater","Crossocheilus oblongus","siamese algae eater, black lateral stripe through the tail"),
  F("guppy","Poecilia reticulata","male fancy guppy with a big flowing blue and orange mosaic delta tail"),
  F("endler","Poecilia wingei","male endler's livebearer, neon green, orange and black, double sword tail"),
  F("platy","Xiphophorus maculatus","red wagtail platy, red-orange body, black fins"),
  F("swordtail","Xiphophorus hellerii","male green swordtail with red lateral line and long sword on the lower tail lobe"),
  F("black-molly","Poecilia sphenops","black molly, velvet black"),
  F("sailfin-molly","Poecilia latipinna","male sailfin molly, silver-green with dotted rows and a huge sail dorsal"),
  F("betta-male","Betta splendens","male halfmoon betta, royal blue and red, huge flowing fins fully flared"),
  F("betta-female","Betta splendens","female plakat betta, turquoise and red, short fins"),
  F("dwarf-gourami","Trichogaster lalius","male dwarf gourami, turquoise and red diagonal bars, thread-like pelvic feelers"),
  F("honey-gourami","Trichogaster chuna","male honey gourami, honey orange, dark throat, thread-like pelvic feelers"),
  F("pearl-gourami","Trichopodus leerii","male pearl gourami, pearl lace pattern, orange throat, long thread-like pelvic feelers"),
  F("blue-gourami","Trichopodus trichopterus","blue three-spot gourami, powder blue marbling, long thread-like pelvic feelers"),
  F("angelfish","Pterophyllum scalare","silver freshwater angelfish, disc body, four black bars, very tall fins","Portrait-like body: fit the full fin height in the frame."),
  F("angelfish-koi","Pterophyllum scalare","koi angelfish, white, black and orange, very tall fins","Portrait-like body: fit the full fin height in the frame."),
  F("discus","Symphysodon aequifasciatus","turquoise discus, round disc body with red and turquoise striations"),
  F("german-blue-ram","Mikrogeophagus ramirezi","male german blue ram, yellow and electric blue with black bars and tall first dorsal rays"),
  F("bolivian-ram","Mikrogeophagus altispinosus","bolivian ram, gold with red edged lyre tail"),
  F("apistogramma-cacatuoides","Apistogramma cacatuoides","male cockatoo dwarf cichlid, orange spotted fins with tall crest"),
  F("kribensis","Pelvicachromis pulcher","female kribensis, magenta belly, gold and black fins"),
  F("electric-yellow-cichlid","Labidochromis caeruleus","electric yellow lab cichlid, black dorsal stripe"),
  F("demasoni","Chindongo demasoni","demasoni mbuna cichlid, dark blue and pale blue bars"),
  F("peacock-cichlid","Aulonocara stuartgranti","male peacock cichlid, metallic blue with orange-red shoulder"),
  F("frontosa","Cyphotilapia frontosa","adult frontosa cichlid with nuchal hump, black and white-blue bars"),
  F("oscar","Astronotus ocellatus","tiger oscar cichlid, dark with orange marbling and tail eyespot"),
  F("convict-cichlid","Amatitlania nigrofasciata","convict cichlid, grey-blue with black bars"),
  F("electric-blue-acara","Andinoacara pulcher","electric blue acara, bright powder blue with orange edged fins"),
  F("firemouth-cichlid","Thorichthys meeki","firemouth cichlid, red throat and belly"),
  F("severum","Heros efasciatus","gold severum cichlid, tall gold body with red speckles"),
  F("bronze-cory","Corydoras aeneus","bronze corydoras, armoured plates, barbels"),
  F("panda-cory","Corydoras panda","panda corydoras, pale pinkish with black eye mask, dorsal and tail spot, barbels"),
  F("sterbai-cory","Corydoras sterbai","sterba's corydoras, dark with white dots, orange fin spines, barbels"),
  F("pygmy-cory","Corydoras pygmaeus","pygmy corydoras, silver with a thin black lateral line, barbels"),
  F("bristlenose-pleco","Ancistrus cirrhosus","male bristlenose pleco, dark brown with pale dots, bristles on the snout, lateral view"),
  F("common-pleco","Pterygoplichthys pardalis","sailfin pleco, leopard maze pattern, tall sail dorsal, lateral view"),
  F("zebra-pleco","Hypancistrus zebra","zebra pleco L046, white with black stripes, lateral view"),
  F("otocinclus","Otocinclus vittatus","otocinclus catfish, small, pale with a dark lateral stripe, lateral view"),
  F("upside-down-catfish","Synodontis nigriventris","upside-down catfish in normal upright posture, mottled brown, feathered barbels"),
  F("pictus-catfish","Pimelodus pictus","pictus catfish, silver with black spots, very long white whiskers swept back along the body"),
  F("glass-catfish","Kryptopterus vitreolus","glass catfish, completely transparent body with visible spine and silver organ sac"),
  F("clown-loach","Chromobotia macracanthus","clown loach, orange with three black wedges, red fins"),
  F("kuhli-loach","Pangio kuhlii","kuhli loach, eel-like, held perfectly straight, orange-pink with dark brown bands"),
  F("yoyo-loach","Botia almorhae","yoyo loach, silver with dark reticulated letters"),
  F("boesemani-rainbowfish","Melanotaenia boesemani","male boeseman's rainbowfish, blue-grey front, orange rear"),
  F("dwarf-neon-rainbowfish","Melanotaenia praecox","male dwarf neon rainbowfish, electric blue scales, red fins"),
  F("lyretail-killifish","Aphyosemion australe","male lyretail killifish, orange-brown with red dots, white tipped lyre tail"),
  F("pea-puffer","Carinotetraodon travancoricus","pea puffer, yellow-green with dark blotches, round body"),
  F("goldfish-comet","Carassius auratus","comet goldfish, metallic orange, long forked tail"),
  F("goldfish-oranda","Carassius auratus","red cap oranda goldfish, white with red head growth, double flowing tail"),
  F("goldfish-shubunkin","Carassius auratus","shubunkin goldfish, calico blue, orange, black and white"),
  F("koi","Cyprinus rubrofuscus","kohaku koi, white with red patches"),
  F("black-ghost-knifefish","Apteronotus albifrons","black ghost knifefish, black with white tail bands, long ribbon anal fin"),
  F("silver-arowana","Osteoglossum bicirrhosum","silver arowana, huge opalescent scales, chin barbels, long dorsal and anal fins"),
  F("marbled-hatchetfish","Carnegiella strigata","marbled hatchetfish, deep keel-shaped chest"),
  F("silver-dollar","Metynnis argenteus","silver dollar, round silver disc body, reddish anal fin"),
  F("fantail-goldfish","Carassius auratus","fantail fancy goldfish, metallic orange-red over white belly, short egg-shaped body, smooth head WITHOUT any head growth, tall single dorsal fin, paired double tail fin held open"),
  F("black-moor","Carassius auratus","black moor telescope goldfish, velvet black egg-shaped body, smooth head without growth, one large protruding telescope eye, tall dorsal fin, flowing double tail","The fins are dark charcoal membranes with visible rays, clearly darker than the background."),
  F("lionhead-goldfish","Carassius auratus","red lionhead goldfish, deep orange-red egg-shaped body, raspberry-like head growth over crown and cheeks, smoothly arched back with absolutely NO dorsal fin, short double tail"),
  F("rainbow-shark","Epalzeorhynchos frenatum","rainbow shark minnow, slender charcoal grey body with fine scales, a dark spot at the tail root, EVERY fin bright orange-red including the tall dorsal and the forked tail, small barbels"),
  F("chinese-algae-eater","Gyrinocheilus aymonieri","chinese algae eater, long slender pale golden-brown body, dark brown zigzag stripe of joined blotches from snout to tail, underslung sucker mouth, small high-set eye, clear fins with small dark dots"),
  F("blood-parrot-cichlid","Amphilophus hybrid","blood parrot cichlid, bright orange-red all over, very deep round body, steep forehead with a notch above the eye, small beak-like mouth, large pale yellow eye with a dark pupil"),
  F("giant-danio","Devario malabaricus","giant danio, steel blue streamlined body with three blue horizontal stripes separated by thin golden-yellow lines, short broken yellow bars behind the gill cover, dorsal fin set far back"),
  F("gold-barb","Barbodes semifasciolatus","gold barb, bright golden-yellow body with a metallic sheen, a few small irregular black blotches along the upper flank and a black spot at the tail root, orange-red fins"),
  F("pepper-corydoras","Hoplisoma paleatum","peppered corydoras catfish, olive-bronze armoured plates with irregular blue-black blotches and a greenish sheen, pale belly, speckled tail fin, short barbels"),
  F("dojo-loach","Misgurnus anguillicaudatus","dojo loach (weather loach), long cylindrical eel-like body held perfectly straight, yellow-brown with dark brown freckles and a paler belly, small rounded tail fin, short dorsal fin behind the middle, five pairs of short barbels around a small downturned mouth"),
  // Plants --------------------------------------------------------------
  P("anubias-leaf","a single leaf of Anubias barteri, leathery dark green, heart-lance shape, with its petiole pointing straight down"),
  P("java-fern-leaf","a single leaf of Java fern Microsorum pteropus, long lance leaf with bumpy midrib and slight sori, stalk pointing straight down"),
  P("amazon-sword-leaf","a single leaf of Amazon sword Echinodorus, bright green long lanceolate leaf with parallel curved veins, petiole pointing straight down"),
  P("crypt-green-leaf","a single submerged leaf of Cryptocoryne wendtii green, wavy edge, petiole pointing straight down"),
  P("crypt-brown-leaf","a single submerged leaf of Cryptocoryne wendtii brown, bronze-red hammered texture, wavy edge, petiole pointing straight down"),
  P("vallisneria-blade","one straight ribbon-like blade segment of Vallisneria, translucent green with fine parallel veins and tiny side teeth, running the full height of the frame"),
  P("bucephalandra-leaf","a single leaf of Bucephalandra, dark blue-green iridescent with tiny white dots and a wavy edge, petiole pointing straight down"),
  P("tiger-lotus-leaf","a single submerged leaf of red tiger lotus Nymphaea, wine red with dark mottling, round with a deep notch, stem pointing straight down","1024x1024 square"),
  P("rotala-sprig","a submerged stem tip of Rotala rotundifolia, pink-orange top fading to green, small paired narrow leaves, stem vertical"),
  P("ludwigia-sprig","a submerged stem tip of Ludwigia palustris super red, deep red opposite oval leaves, stem vertical"),
  P("bacopa-sprig","a submerged stem of Bacopa caroliniana, light green thick paired oval leaves, stem vertical"),
  P("hygrophila-sprig","a submerged stem of Hygrophila polysperma, light green lance leaves in pairs, stem vertical"),
  P("alternanthera-sprig","a submerged stem tip of Alternanthera reineckii mini, magenta-purple leaves, stem vertical"),
  P("wisteria-leaf","a single submerged leaf of water wisteria Hygrophila difformis, finely divided lacy light green, stalk pointing straight down"),
  P("water-sprite-frond","a single frond of water sprite Ceratopteris thalictroides, finely branched bright green, stalk pointing straight down"),
  P("cabomba-whorl","a single whorl of Cabomba caroliniana seen from directly above, feathery fan leaves radiating from the centre","1024x1024 square"),
  P("hornwort-whorl","a single whorl of hornwort Ceratophyllum demersum seen from directly above, stiff forked needles radiating from the centre","1024x1024 square"),
  P("pogostemon-whorl","a single whorl of Pogostemon stellatus seen from directly above, long thin purple-green leaves radiating from the centre","1024x1024 square"),
  P("monte-carlo-patch","a dense patch of Micranthemum Monte Carlo seen from directly above, tiny round bright green leaves, irregular natural outline","1024x1024 square"),
  P("hairgrass-tuft","a small tuft of dwarf hairgrass Eleocharis seen from the side, thin bright green blades fanning up from the base"),
  P("java-moss-clump","a flat spread clump of Java moss Taxiphyllum, fine irregular branching green strands, irregular outline","1024x1024 square"),
  P("christmas-moss-frond","a single layered triangular frond of Christmas moss Vesicularia montagnei"),
  P("frogbit-rosette","a floating Amazon frogbit Limnobium laevigatum rosette seen from directly above, round glossy leaves","1024x1024 square"),
  P("red-root-floater","a floating red root floater Phyllanthus fluitans cluster seen from directly above, round red-green water repellent leaves","1024x1024 square"),
  P("duckweed-cluster","a loose natural cluster of about forty duckweed fronds Lemna seen from directly above","1024x1024 square"),
  P("aponogeton-leaf","a single long crinkled translucent leaf of Aponogeton crispus with ruffled edges, petiole pointing straight down"),
  // Materials -----------------------------------------------------------
  M("seiryu-stone","blue-grey seiryu aquascaping limestone with white calcite veins and deep weathering"),
  M("dragon-stone","ohko dragon stone, ochre and brown clay stone with pits and holes"),
  M("lava-rock","dark red-black lava rock with fine open pores"),
  M("slate","split dark grey slate with layered cleavage"),
  M("river-stone","smooth grey-brown speckled granite river stone surface"),
  M("petrified-wood","petrified wood, banded brown and cream agate grain"),
  M("sandstone","weathered golden sandstone with fine strata"),
  M("driftwood","waterlogged dark brown malaysian driftwood, deep twisted grain and cracks"),
  M("spider-wood","pale tan spider wood azalea root surface, smooth twisted grain"),
  M("carrara-marble","polished white Carrara marble with soft grey veining"),
  M("nero-marquina-marble","polished black Nero Marquina marble with sharp white veins"),
  M("verde-marble","polished deep green Verde Alpi marble with pale veins"),
  M("travertine","honed ivory travertine with natural pits"),
  M("walnut","oiled American walnut planks, vertical grain"),
  M("oak","natural white oak planks, vertical grain"),
  M("mahogany-antique","antique flame mahogany veneer with aged shellac patina, vertical grain"),
  M("reclaimed-pine","reclaimed old pine boards, nail holes, saw marks, vertical grain"),
  M("aged-brass","aged unlacquered brass sheet with brown patina and fine scratches"),
  M("verdigris-bronze","old bronze with green verdigris patina"),
  M("blackened-steel","blackened hot rolled steel plate with subtle mill scale"),
  M("concrete","board-formed architectural concrete, pale grey"),
  M("limewash-plaster","hand-trowelled limewash plaster wall, warm off-white"),
  M("old-brick","old reclaimed red brick wall with lime mortar, running bond"),
  M("tan-leather","aged cognac brown leather with fine creases"),
  M("terracotta","old terracotta with lime bloom"),
  M("herringbone-parquet","antique oak herringbone parquet floor, honey brown"),
  M("persian-rug","a worn antique Persian Heriz rug field pattern in madder red and indigo, woven wool"),
  M("terrazzo","terrazzo floor, white with warm marble chips"),
  M("damask-wallpaper","antique dark green damask wallpaper with aged gold pattern"),
  M("book-spines","a straight row of antique leather book spines with gilt titling that is illegible, filling the frame, upright books side by side"),
  M("aqua-soil","dark brown planted aquarium soil granules, 2 to 4 mm round porous balls"),
  M("black-sand","fine black aquarium sand grains"),
  M("natural-sand","fine pale beige natural river sand grains"),
  M("river-gravel","mixed natural river gravel pebbles 4 to 8 mm, tan, grey and brown"),
  M("white-aragonite","white aragonite sand with tiny shell fragments"),
  M("mossy-stone","weathered limestone garden stone with thin moss and lichen"),
  // Extra plates for plants part 1 (leafy) ---------------------------
  P("bolbitis-frond","a single mature submerged frond of African water fern Bolbitis heudelotii, dark translucent emerald green, pinnate with about ten pairs of lobed, wavy pinnae tapering to the tip, flattened out, black stalk pointing straight down"),
  P("banana-plant-leaf","a single submerged leaf of the banana plant Nymphoides aquatica, round heart-shaped floating-heart leaf with a deep narrow notch at the bottom where the thin stem joins, olive green with a reddish rim and fine radiating veins, stem pointing straight down","1024x1024 square"),
  P("rhizome-segment","one perfectly straight bare segment of thick Anubias rhizome, green and tan with closely spaced ring nodes and crescent leaf scars, all leaves and roots removed, constant thickness, running the full height of the frame"),
  P("tiger-lotus-leaf-b","a single young submerged leaf of tiger lotus Nymphaea lotus, bronze-green to red with irregular dark purple blotches, slightly ruffled edge, arrow-round shape with a deep notch, stem pointing straight down","1024x1024 square"),
  P("anubias-leaf-b","a single older leaf of Anubias barteri var. nana, broad oval, leathery, slightly asymmetric, prominent pale midrib and side veins, faint algae specks, with its petiole pointing straight down"),
  P("amazon-sword-leaf-b","a single older submerged leaf of Amazon sword Echinodorus grisebachii, long lance shape, slightly asymmetric with a gently wavy edge, prominent pale parallel veins and cross veins, a few pinholes, petiole pointing straight down"),
  // Critters ------------------------------------------------------------
  C("cherry-shrimp","female red cherry shrimp Neocaridina davidi, painted fire red grade, deep opaque red with fine darker speckling and slightly clearer lower edges"),
  C("blue-velvet-shrimp","female blue velvet shrimp Neocaridina davidi, deep saturated translucent cobalt blue with fine dark speckling"),
  C("amano-shrimp","female Amano shrimp Caridina multidentata, translucent grey-beige glassy body with a row of reddish-brown dashes and dots along the flank and a pale line along the back"),
  C("crystal-red-shrimp","crystal red shrimp Caridina cantonensis, opaque porcelain white and deep red broad bands"),
  CS("axolotl-skin","the smooth moist pale pink skin of a leucistic axolotl, very fine pores, faint capillaries, subtle mottling and a few tiny golden and dark freckles"),
  CS("frog-skin","the granular olive-brown back skin of an African dwarf frog Hymenochirus, densely covered in tiny rounded warts, with irregular dark brown spots"),
  CS("crayfish-shell","the carapace of an electric blue crayfish Procambarus alleni, vivid cobalt blue chitin with fine pits, tiny granules, and darker and lighter blue mottling"),
  CS("crab-shell","the carapace of a vampire crab Geosesarma dennerle, deep violet-purple chitin with cream-lilac blotches, fine granules and pits"),
  CS("snail-skin","the wet foot and head skin of a freshwater apple snail, grey-beige with fine dark speckles, small polygonal wrinkles and tubercles"),
  CS("nerite-shell","the unrolled outer shell surface of a tiger nerite snail Vittina semiconica, glossy amber orange with rows of irregular black triangular dashes running across fine vertical growth lines"),
  // Extra plates for plants part 2 (stems, mosses, floaters) ----------
  P("stem-leaves-red","a herbarium style sheet of fifteen separate detached submerged leaves in a clean grid of 3 rows and 5 columns, no leaf touches another, every leaf lies flat, tip pointing straight up and short petiole straight down, wide black gaps. Top row: five narrow lance-oval leaves of Rotala rotundifolia, pink-orange, salmon and pale olive. Middle row: five broad oval pointed leaves of Ludwigia palustris super red, deep translucent red with pale veins. Bottom row: five long wavy lance leaves of Alternanthera reineckii, magenta to purple-bronze with pink midrib"),
  P("stem-leaves-green","a herbarium style sheet of fifteen separate detached submerged leaves in a clean grid of 3 rows and 5 columns, no leaf touches another, every leaf lies flat, tip pointing straight up and short petiole straight down, wide black gaps. Top row: five thick oval round-tipped leaves of Bacopa caroliniana, light green, one slightly bronze, with several faint parallel veins. Middle row: five lance leaves of Hygrophila polysperma, light green with pale net venation. Bottom row: five small round to oval bright green leaves of Micranthemum Monte Carlo with a tiny stalk"),
  P("salvinia-leaves","nine separate floating leaf pairs of Salvinia auriculata seen from directly above in a clean 3 by 3 grid, none touching, each pair is two oval velvety pale green leaves joined at the middle with a fold along the midrib and rows of tiny white water repellent hairs, natural small differences between pairs","1024x1024 square"),
  P("water-lettuce-leaves","six separate detached leaves of water lettuce Pistia stratiotes in a clean grid of 2 rows and 3 columns, none touching, each leaf is wedge shaped with a broad softly notched tip pointing straight up and a narrow base straight down, velvety pale blue-green with deep parallel ribs fanning from the base","1024x1024 square"),
  P("floater-roots","nine separate single roots of floating aquarium plants hanging straight down side by side with wide black gaps, none touching, each root runs the full height of the frame and tapers to the bottom. First four: cream white Limnobium frogbit roots, each a thin central thread with a dense fringe of fine feathery root hairs. Next three: thin crimson red Phyllanthus fluitans roots with short fine side hairs. Last two: brown-grey feathery Pistia roots"),
  P("moss-strands","ten separate single strands of Java moss Taxiphyllum barbieri lying side by side in 2 rows of 5, none touching, wide black gaps, growing base down and tip up, each strand is a hair-thin stem densely covered with tiny overlapping pointed translucent leaves and a few irregular side branches, bright fresh green tips and darker olive older parts"),
  M("rusted-iron","heavily corroded old wrought iron recovered from water, dark brown-black with layered orange and umber rust scale, pitting and flaking"),
  M("celadon-glaze","antique Longquan celadon porcelain glaze, soft jade grey-green, very fine irregular brown-stained crackle network, tiny pinholes"),
  M("coconut-shell","cleaned dark brown coconut shell exterior with fine longitudinal fibres, pale scratches and remains of coir"),
  M("algae-film","thin patchy aquarium biofilm on pale stone, olive green and brown diatom algae with small tufts, bare stone showing through in places"),
];

// Room one-offs (study) --------------------------------------------------
const R = (id, what, size = "1536x1024 landscape") => ({ id, kind: "rooms", size, prompt:
`${what} Perfectly flat even cross-polarised light, no shadows, no specular glare, no vignette, no perspective, no watermark, photorealistic, extremely detailed.` });
PLATES.push(
  R("study-spines-a","Archival straight-on orthographic scan of exactly sixteen separate antique leather-bound book spines from the 17th to 19th century, standing upright side by side as individual objects with a clear vertical gap between neighbours. Every spine is a perfectly vertical upright rectangle seen exactly from the front, only the spine is visible, never the covers. Mixed bindings: dark brown calf, tree calf, oxblood morocco, bottle green morocco, navy morocco, tan sheep, black goatskin. Raised bands, faded gilt tooling between the bands, contrasting title labels with tiny illegible gilt lettering, rubbed joints, scuffs, small cracks. The spines vary in width and all fill about 95% of the frame height. Solid pure white background (#ffffff) in the gaps."),
  R("study-spines-b","Archival straight-on orthographic scan of exactly eighteen separate 18th and 19th century book spines, standing upright side by side as individual objects with a clear vertical gap between neighbours. Every spine is a perfectly vertical upright rectangle seen exactly from the front, only the spine is visible, never the covers. Mixed quiet bindings: faded cloth in olive, slate blue, rust and brown, half calf over marbled boards, plain worn brown calf, russet leather, a few honey coloured vellum. Several belong to matching multi-volume sets. Simple gilt rules, small paper or leather labels with tiny illegible lettering, sun fading, rubbed head caps and frayed corners. The spines vary in width and all fill about 95% of the frame height. Solid pure white background (#ffffff) in the gaps."),
  R("study-rug","Orthographic top-down museum scan of one complete antique Persian Heriz rug, circa 1900, lying perfectly flat, long axis horizontal. The rug fills the entire frame edge to edge, its outer selvedge coincides with the frame border, no floor and no fringe visible. Large geometric star medallion in madder red and indigo, ivory corner spandrels, angular vines and palmettes, a wide indigo turtle border with narrow guard borders. Natural dyes with abrash, low worn wool pile, small areas of wear, visible hand-knotted texture."),
  R("study-engraving","Flat scan of an antique hand-coloured copperplate botanical engraving, circa 1800, of the white water lily Nymphaea alba: a whole plant with floating leaves, open flower, bud, curling stems and rhizome, and two small detail studies of the fruit and stamens. Fine etched lines with delicate watercolour washes on aged cream laid paper with a faint plate mark, light foxing and toning at the edges, one tiny line of illegible copperplate script at the bottom. The paper fills the entire frame edge to edge.","1024x1536 portrait"),
  R("study-globe-map","Flat equirectangular projection of a complete antique terrestrial globe map, English cartography circa 1810: all continents in their correct places, fine engraved coastlines, rivers and mountain hachures, faint hand-coloured borders in rose, sage and ochre, latitude and longitude grid, ecliptic line, tiny illegible place names, a small cartouche in the south Pacific. Aged honey-brown varnish with fine crackle. The map fills the entire frame edge to edge with no border and no margin, the left edge continues seamlessly into the right edge."),
  R("study-window-view","The garden of an old English country house seen on a soft overcast late autumn afternoon, photographed with a very shallow depth of field so that everything is heavily out of focus: pale grey sky in the upper half, misty bare oaks and dark yew hedges at the horizon, a damp muted green lawn with fallen leaves below. No window frame, no people, no buildings, no text.","1024x1536 portrait"),
);

// Hardscape and botanicals (assets-src/blender/hardscape). Leaves sit in "materials" so they do not wait for the plant queue.
PLATES.push(
  { ...P("almond-leaf-dry", "a single whole dried fallen Indian almond leaf (Terminalia catappa), matte brown leaf litter, broad obovate outline that is widest near the rounded tip and narrows to a short stalk, pale raised midrib and side veins, uneven russet, chestnut and dark brown blotches, a few small insect holes and a slightly ragged margin, stalk pointing straight down"), kind: "materials" },
  { ...P("oak-leaf-dry", "a single whole dried fallen English oak leaf (Quercus robur), matte brown leaf litter, deeply lobed outline with five rounded lobes on each side, pale raised midrib and side veins, uneven tan to dark brown, small blemishes, short stalk pointing straight down"), kind: "materials" },
  M("holey-limestone", "the weathered outer surface of Texas holey rock, honeycomb limestone, chalky cream white to pale warm grey, faint ochre staining, tiny shallow pits and hairline cracks, no large holes"),
  M("milky-quartz", "a natural rough milky quartz surface, cloudy white to pale translucent grey, internal veils and fine fracture lines, thin honey-orange iron staining along a few cracks"),
  M("bamboo-culm", "the smooth outer skin of dried tonkin bamboo canes, pale straw yellow with faint green, very fine vertical fibres and light brown mottling and scratches, no nodes and no gaps between canes"),
);

// Conservatory (assets-src/blender/rooms/conservatory_textures.py). Its own folder, so that rooms can be generated side by side.
PLATES.push(
  { ...R("conservatory-garden", "The old walled garden of an English country house in early summer on a hazy bright day, seen at eye height through a very wide aperture lens, so that everything is softly out of focus but still readable as plants. The upper 45% is a luminous milky pale sky with a faint warm haze. In the middle a dense belt of tall mature lime, beech and yew trees in several depths of green. Below them deep layered borders with ferns, foxgloves, white roses, box balls and hydrangeas, and at the bottom a narrow strip of lawn and gravel. Rich natural deep greens, soft light, the same density of planting over the whole width, no focal point. No window frame, no greenhouse, no building, no people, no text."), kind: "conservatory" },
  { ...P("conservatory-leaves", "a herbarium style sheet of eighteen separate detached living leaves in a clean grid of 3 rows and 6 columns, no leaf touches another, every leaf lies flat, tip pointing straight up and petiole straight down, wide black gaps. Top row: six leaves of common ivy Hedera helix, three to five pointed lobes, dark green with pale veins, different sizes and ages. Middle row: six round scalloped leaves of zonal geranium Pelargonium hortorum, soft green with a faint bronze horseshoe zone, one slightly yellowed. Bottom row: six glossy elliptic leaves of a lemon tree, mid to dark green with a pale midrib", "1536x1024 landscape"), kind: "conservatory" },
  { ...P("conservatory-fronds", "a herbarium style sheet of separate detached fern and palm parts in 3 clean rows, nothing touches, everything lies flat, tips pointing straight up, wide black gaps. Top row: twelve single detached leaflets (pinnae) of Boston sword fern Nephrolepis exaltata, each a narrow lance shape about five times longer than wide with a finely scalloped edge, a small ear at the base and a fine midrib, fresh to mid green, two with brown tips. Middle row: ten single detached leaflets of a kentia palm Howea forsteriana, each a long narrow ribbon tapering to a fine point with straight parallel veins, deep green, two with dry tan tips. Bottom row: six whole strap shaped fronds of bird's nest fern Asplenium nidus, glossy apple green with a dark midrib and gently wavy edges"), kind: "conservatory" },
  { ...P("conservatory-flowers", "a flat archival sheet in 3 clean rows, nothing touches, wide black gaps. Top row: six single fully open five-petalled florets of zonal geranium Pelargonium, coral red with a small paler eye, seen exactly from the front. Middle row: three more florets seen half from the side and three small groups of closed green and red geranium buds on thin stalks. Bottom row: five antique paper seed packets from about 1900 standing upright, aged cream paper with hand-coloured lithographs of sweet peas, tomatoes, lettuce, nasturtium and fern, creased and slightly stained, lettering illegible", "1536x1024 landscape"), kind: "conservatory" },
);

// Room one-offs (night lounge)
PLATES.push(
  R("night-lounge-canvas","Flat straight-on scan of one contemporary abstract painting on linen canvas, portrait format, oil and cold wax worked with a wide palette knife. Three or four large calm overlapping shapes with soft irregular edges: a heavy charcoal black mass, a broad field of warm bone white, a burnt ochre and rust band, a small block of deep bottle green, thin scraped lines where older layers show through. Visible canvas weave, dragged paint, dry brush edges, small scratches and ridges. Restrained, quiet, mid-century in spirit. The painting fills the entire frame edge to edge, no frame, no border, no signature, no lettering.","1024x1536 portrait"),
  R("night-lounge-limewash","Straight-on photograph of a three metre wide section of an interior wall finished in dark limewash paint, deep warm charcoal with a hint of brown and olive. Matt mineral surface, cloudy tonal variation from wide overlapping crossed block brush strokes, some patches chalkier and lighter, some darker, very fine brush marks and a few tiny trowel ridges in the plaster below. Even all over, no gradient from side to side, no objects, no corners, no skirting, fills the entire frame edge to edge."),
  R("night-lounge-city-night","View over a large modern city at night from a high apartment, photographed with a fast lens focused close by, so that the whole city is softly out of focus. The horizon lies exactly at half height. Dark blocks of towers and mid-rise buildings with hundreds of small warm and a few cool white window lights that melt into round soft bokeh discs, streams of amber street lights far below in the lower half, a few red aircraft warning lights, deep blue-black clear sky with a faint violet and amber haze above the skyline. No window frame, no reflections, no people, no lettering, no moon."),
  R("night-lounge-city-day","View over a large modern city on a soft overcast late afternoon from a high apartment, photographed with a fast lens focused close by, so that the whole city is softly out of focus. The horizon lies exactly at half height. Pale grey luminous sky, hazy blue-grey towers that fade with distance, mid-rise blocks in stone, brick and glass, and streets with a few trees far below in the lower half. No window frame, no reflections, no people, no lettering."),
);

// Room one-offs (loft). Own kind, so that rooms built at the same time do not wait for each other.
PLATES.push(
  { ...R("loft-window-view", "The view from an upper floor window of an old industrial quarter on a clear late autumn afternoon, photographed with a very shallow depth of field so that everything is heavily out of focus: a wide pale golden sky with a soft low sun glow at the left fills the upper 60%, below it a row of red brick warehouses with rows of windows, one wooden rooftop water tower, flat roofs and a few bare tree tops, all at eye level or below. No window frame, no people, no text."), kind: "loft" },
  { ...R("loft-record-spines", "Archival straight-on orthographic scan of about one hundred vinyl LP records in their cardboard sleeves, standing upright tightly packed side by side on a shelf, seen exactly from the front so that only the thin spines are visible. Every spine is a perfectly vertical narrow strip about 3 to 4 mm wide that runs the full height of the frame from the top edge to the bottom edge. Mixed used records from the 1950s to 1980s: cream, white, black, faded red, orange, mustard, teal, navy and brown spines, tiny illegible titles, ring wear, scuffed and split edges, yellowed paper, a few thicker box sets. No shelf visible, no gaps, no covers."), kind: "loft" },
  { ...R("loft-rug", "Orthographic top-down museum scan of one complete vintage Turkish Oushak rug from the 1930s, heavily worn and sun faded, lying perfectly flat, long axis horizontal. The rug fills the entire frame edge to edge, its outer selvedge coincides with the frame border, no floor and no fringe visible. Large soft open medallion, sparse angular vines, wide border with palmettes. Muted washed-out palette of dusty terracotta, faded brick rose, warm sand, camel and grey-blue. Threadbare low pile with the cotton foundation showing through in patches, abrash, visible hand-knotted texture."), kind: "loft" },
  { ...R("loft-book-spines", "Archival straight-on orthographic scan of exactly eighteen separate modern hardback and paperback book spines from the 1950s to today, standing upright side by side as individual objects with a clear vertical gap between neighbours. Every spine is a perfectly vertical upright rectangle seen exactly from the front, only the spine is visible, never the covers. Art, architecture and photography monographs, design classics, cloth-bound novels and worn paperbacks: off-white, black, warm grey, mustard, brick red, olive, petrol blue, bare linen. Small plain illegible titles, creased paperback spines, scuffs, rubbed corners, slight yellowing. The spines vary in width and all fill about 95% of the frame height. Solid pure white background (#ffffff) in the gaps."), kind: "loft" },
);

// Room one-offs (marble hall). Own kind, so that rooms built at the same time do not wait for each other.
PLATES.push(
  { ...R("marble-hall-courtyard", "The formal courtyard garden of an Italian neoclassical villa on a bright hazy morning, seen at eye height through a tall window and photographed with a very fast lens focused close by, so that everything is softly out of focus but still readable: a pale warm limestone arcade with a low terracotta roof across the middle distance, a row of four slender dark green Italian cypresses, clipped low box hedges, a pale gravel court with the hint of a round stone basin, and a large luminous milky pale sky that fills the upper half. The horizon lies exactly at half the image height. Muted natural colours, low contrast. No window frame, no people, no text."), kind: "marble-hall" },
  { ...R("marble-hall-slab-a", "Straight-on flat scan of one single uncut book-match grade slab of honed Italian Statuario Carrara marble, portrait format. Clean cool white ground with a very soft cloudy grey mottling, and a few long elegant grey veins that sweep diagonally from the lower left to the upper right, branching and fading, with fine hairline veins between them. Generous calm white areas. The stone fills the entire frame edge to edge, no joints, no edge of the slab, no reflections.", "1024x1536 portrait"), kind: "marble-hall" },
  { ...R("marble-hall-slab-b", "Straight-on flat scan of one single uncut slab of honed Bianco Carrara marble, portrait format. Pale cool white to very light grey ground, soft smoky feathered grey veining that drifts mostly vertically with a slight slant, thin broken hairlines, a few faint warm ochre traces along one vein, large quiet areas. The stone fills the entire frame edge to edge, no joints, no edge of the slab, no reflections.", "1024x1536 portrait"), kind: "marble-hall" },
  { ...R("marble-hall-boucle", "Top-down flat scan of a heavy wool boucle upholstery fabric, exactly 20 centimetres across, in warm oatmeal with slightly darker flax flecks. Dense small irregular loops and curls of yarn, clearly visible individual fibres, completely even coverage, no folds, no seams, no pattern repeat. The cloth fills the entire frame edge to edge.", "1024x1024 square"), kind: "marble-hall" },
);

// Room one-offs (oak house). Own kind, so that rooms built at the same time do not wait for each other.
PLATES.push(
  { ...R("oak-house-garden","A quiet Japanese moss garden seen on a soft hazy autumn morning, photographed with a very shallow depth of field so that everything is heavily out of focus: pale luminous mist in the upper third, a few slender maple trees with thinning amber and green leaves, a low dark clipped hedge, soft green moss mounds and one large grey stone below. No window frame, no people, no buildings, no lanterns, no text.","1024x1536 portrait"), kind: "oak-house" },
  { ...R("oak-house-rift-oak","Seamless tileable straight-on orthographic macro scan of one single uninterrupted sheet of rift-sawn European white oak veneer, about 60 centimetres wide. Very straight, fine, perfectly vertical grain, small dark open pores as short vertical dashes, faint pale medullary flecks, quiet natural variation from pale straw to light honey, matte soaped finish. No knots, no cathedral arches, no board joints, no gaps. Fills the frame edge to edge with uniform density and repeats seamlessly in both directions.","1024x1024 square"), kind: "oak-house" },
  { ...R("oak-house-glaze","Seamless tileable straight-on orthographic macro scan of the surface of a hand-thrown Japanese stoneware pot, about 25 centimetres wide: thick matte oatmeal white kohiki slip glaze over iron-rich clay, fine scattered dark brown iron speckles of different sizes, tiny pinholes, soft horizontal throwing lines, faint warm grey and buff clouding where the glaze runs thinner. Flat surface, no pot outline, no curvature, fills the frame edge to edge and repeats seamlessly in both directions.","1024x1024 square"), kind: "oak-house" },
  { ...R("oak-house-ink","Flat scan of one original minimal Japanese sumi-e ink painting on natural warm white handmade kozo paper: three small slender river fish swimming together, painted with a few confident wet brush strokes in soft greys and black, slight ink bleeding into the paper fibres, two faint curved lines of pale grey wash suggest a current, very large empty areas of paper. The fish sit slightly below the middle. No writing, no signature, no red seal. The paper fills the entire frame edge to edge.","1024x1536 portrait"), kind: "oak-house" },
);
