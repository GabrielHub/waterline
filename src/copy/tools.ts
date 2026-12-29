/** `cycling` is true until the filter is ready. The tank may or may not hold animals by then. */
interface SaltPlan {
  rate: string;
  warmth: string;
  cycling: boolean;
}
const changeWater = (cycling: boolean): string =>
  cycling ? "If animals are in the tank, change" : "Change";

/** Words for the calculators at /tools. */
export const tools = {
  index: {
    /** Read aloud: what is seen is the volume alone. */
    title: (water: string) => `Tools for a tank with ${water} of water`,
    intro: (tank: string) => `Results for ${tank}. Open a tool to change the numbers.`,
    introSample: "These results are for the sample tank. Set up your tank to see your own.",
    more: "More tools",
  },

  shared: {
    allTools: "View all tools",
    change: (what: string, now: string) => `Change ${what}, now ${now}`,
    loading: "Opening the library",
    noLibrary:
      "The library did not load, so these figures leave out your animals, plants and substrate. Check your connection, then try again.",
    copyLink: "Copy link",
    linkCopied: "Link copied with these numbers.",
    linkFailed: "Copy failed. Use the address bar instead.",
    inputs: "Calculator inputs",
    sampleTank: "the sample tank",
    filledFrom: (tank: string) => `Values from ${tank}.`,
    reset: (tank: string) => `Reset to ${tank}`,
    basis: "How the calculation works",
    readMore: "Read more",
    related: "Related tools",
    material: "Substrate",
    unknownMaterial: "Sand or gravel",
    length: "Length",
    width: "Width",
    height: "Height",
    lid: "lid",
    lids: { on: "with a lid", off: "without a lid" },
    waterVolume: "Water in the tank",
    waterVolumeHint:
      "Allow for the space taken up by rocks and substrate, the material on the bottom. The tank label gives the full volume.",
    doseSketch: (litres: string) =>
      `Front view of the tank, drawn to scale. This dose is for ${litres} of water.`,
    doseCaption: "The water this dose is for",
    waterTemp: "Water temperature",
    ppm: "ppm",
    tests: { ammonia: "ammonia", nitrite: "nitrite", nitrate: "nitrate" },
    noAnimals:
      "If your tank has no animals yet, ammonia and nitrite are normal while the filter matures.",
    example: (reading: string, test: string) =>
      `This advice is for ${reading}, which is only an example because no ${test} test is saved. Enter your own reading.`,
  },

  items: {
    volume: {
      name: "Tank volume",
      ask: {
        rectangle: "{shape}, {lengthCm} long, {widthCm} front to back and {heightCm} tall.",
        cube: "{shape} with sides of {sideCm}.",
        cylinder: "{shape}, {diameterCm} across and {heightCm} tall.",
        "half-cylinder": "{shape}, {diameterCm} across and {heightCm} tall.",
        "bow-front":
          "{shape}, {lengthCm} long, {widthCm} front to back with a bow of {bowCm}, and {heightCm} tall.",
        hexagon: "{shape} with sides of {sideCm}, {heightCm} tall.",
        corner: "{shape}, {radiusCm} along each wall and {heightCm} tall.",
        "l-shape":
          "{shape}, {lengthCm} long and {widthCm} front to back with {cutLengthCm} by {cutWidthCm} cut out, {heightCm} tall.",
        sphere: "{shape}, {diameterCm} across.",
      },
      askFill:
        "The water stops {gap} below the rim. It covers {bed} of substrate and {decor} of rock and wood.",
      askUnits: "Measured inside the glass, in {units}.",
      rest: "of water",
      method:
        "The calculation uses the inside measurements. Water between the grains makes up about 40% of a layer of sand, gravel or soil. That leaves 60% to subtract from the tank’s full volume.",
      units: "unit",
      unitsNow: { cm: "centimetres", in: "inches" },
      shape: "shape",
      shapesNow: {
        rectangle: "A rectangle",
        cube: "A cube",
        cylinder: "A cylinder",
        "half-cylinder": "A half cylinder",
        "bow-front": "A bow front",
        hexagon: "A hexagon",
        corner: "A rounded corner tank",
        "l-shape": "An L-shape",
        sphere: "A bowl",
      },
      shapes: {
        rectangle: "Rectangle",
        cube: "Cube",
        cylinder: "Cylinder",
        "half-cylinder": "Half cylinder",
        "bow-front": "Bow front",
        hexagon: "Hexagon",
        corner: "Corner, rounded front",
        "l-shape": "L-shape",
        sphere: "Bowl",
      },
      dims: {
        lengthCm: "Length",
        widthCm: "Width (front to back)",
        heightCm: "Height",
        diameterCm: "Diameter",
        sideCm: "Side length",
        radiusCm: "Side along the wall",
        bowCm: "Bow depth",
        cutLengthCm: "Cut-out length",
        cutWidthCm: "Cut-out width",
      },
      gap: "Gap from rim to water",
      bed: "Substrate depth",
      bedHint: "If the substrate slopes, use its average depth.",
      decor: "Rock and wood",
      decorHint: "Count only the volume of the rocks and wood. Leave out the gaps.",
      sentence: (gross: string, water: string) =>
        `Use ${water} to calculate doses, treatments and water changes. The tank holds ${gross} when filled to the rim.`,
      full: (gross: string) => `The tank holds ${gross}, all of it water.`,
      rows: {
        title: "Volume breakdown",
        gross: "Filled to the rim",
        gap: "Space above the water",
        bed: "Substrate grains",
        decor: "Rock and wood",
        water: "Water",
      },
      other: "Water volume in other units",
      litres: "Litres",
      usGallons: "US gallons",
      ukGallons: "UK gallons",
      sketch: (shape: string) => `${shape}, drawn to scale from above and from the front.`,
      above: "From above",
      front: "From the front",
    },

    substrate: {
      name: "Substrate",
      ask: "Cover a floor of {lengthCm} by {widthCm} with {material}, {front} deep at the front and {back} at the back.",
      askBags: "Buy it {unit} in bags of {bag}, {spare}.",
      askSoilBags: "Buy the soil {unit} in bags of {bag}, {spare}.",
      layered: "of soil and sand",
      buyLayers: (soil: number, size: string, sand: number, weight: string) =>
        `For the potting soil, buy ${soil} ${soil === 1 ? "bag" : "bags"} of ${size}. For the quartz sand, buy ${sand} ${sand === 1 ? "bag" : "bags"} of ${weight}.`,
      layers: (soil: string, sand: string) =>
        `Average depths of ${soil} of soil under ${sand} of sand.`,
      bagUnits: { l: "by volume", kg: "by weight" },
      spares: { on: "with 10% extra", off: "with none to spare" },
      method:
        "Multiply length by width and average depth. The weight estimate uses the dry density of the substrate, which varies by a few per cent between batches.",
      front: "Depth at the front",
      back: "Depth at the back",
      bag: "Bag size",
      bagUnit: "how it is sold",
      spare: "how much extra to buy",
      spareHint: "Substrate settles. A later batch rarely matches.",
      figure: "of substrate",
      bags: (size: string, count: number) => (count === 1 ? `bag of ${size}` : `bags of ${size}`),
      answer: (count: number) => (count === 1 ? "1 bag" : `${count} bags`),
      rest: (size: string) => `of ${size}`,
      sentence: (average: string, weight: string) =>
        `The average depth is ${average}. You’ll need about ${weight} of dry substrate.`,
      empty: "Enter a depth to see how much you need.",
      sketch: "Side view of the substrate, drawn to scale. The front of the tank is on the left.",
      caption: "From the side, front on the left",
      frontLabel: (depth: string) => `${depth} at the front`,
      backLabel: (depth: string) => `${depth} at the back`,
      rows: {
        weight: "Dry weight",
        soil: "Potting soil",
        sand: "Quartz sand cap",
        cost: "Usual price",
        costRange: (low: string, high: string) => `${low} to ${high}`,
        slope: "Slope",
        degrees: (n: string) => `${n}°`,
      },
      slides:
        "A slope this steep will slide forwards within weeks. Support it with stones or plastic strips, or raise the front.",
      shallow: (depth: string) =>
        `Rooted plants need deeper substrate. Aim for about ${depth} at the front and more at the back.`,
      sharp: (material: string, names: string) =>
        `${material} can wear down the whiskers (barbels) of ${names}. Smooth sand is safer.`,
    },

    glass: {
      name: "Glass thickness",
      ask: "The longest pane is {lengthCm} long and {heightCm} high, with a {edge} top edge and a safety factor of {safety}.",
      edges: { braced: "braced", rimless: "rimless" },
      rest: "of glass",
      method:
        "This is a planning estimate, so ask a tank maker to confirm the thickness before you build. Divide the design strength of plain float glass (19 MPa) by the safety factor to find the allowed stress. Multiply the bending factor by the weight of water per unit volume and the water depth cubed. Divide by the allowed stress, then take the square root. The formula comes from hobby use and assumes support along every edge. Rimless glass has to be thicker, so the calculator starts with a higher safety factor.",
      length: "Length of longest pane",
      height: "Glass height",
      heightHint: "The calculation assumes your tank is full to the rim.",
      edge: "top edge",
      safety: "Safety factor",
      safetyHint: {
        braced: "A safety factor of 3.8 is usual when braces or a frame support the top edge.",
        rimless:
          "Nothing supports the top edge, so many builders use more than the usual 3.8. This calculator starts at 5. Choose 6 for a more cautious estimate.",
      },
      sentence: (push: string, factor: string) =>
        `The water pushes against the longest pane with a force equivalent to about ${push}. This glass gives a safety factor of ${factor}.`,
      none: "No single sheet",
      noneFigure: "is thick enough",
      noneSentence:
        "Even the thickest standard sheet (25 mm) is too thin. Ask a tank maker to design a tank this deep using laminated glass or acrylic.",
      rows: {
        exact: "Calculated thickness",
        sheet: "Standard sheet thickness",
        factor: "Safety factor with that sheet",
      },
      actual: (mm: string) => `Edge view of ${mm} glass, close to actual size on most screens.`,
      base: "This thickness is for the sides. The base also carries rocks and other loads on small areas, so ask a tank maker how thick it should be.",
      tall: (limit: string) =>
        `For a rimless tank taller than ${limit}, ask a tank maker whether the top edge needs braces or a frame.`,
    },

    weight: {
      name: "Weight and floor load",
      ask: "A tank {lengthCm} long, {widthCm} front to back and {heightCm} tall, on {floor}.",
      askInside:
        "It holds {bed} of {material} and {rock} of dry rock and wood. The stand weighs {stand}.",
      floorsNow: {
        slab: "concrete on the ground",
        timber: "a timber ground floor",
        upstairs: "an upstairs or old timber floor",
      },
      rest: "with stand",
      method:
        "The filled tank includes the tank, water, dry substrate, rocks and wood. The total adds the stand, which is an estimate until you enter its weight. Both figures allow for the water displaced by the rocks and substrate. The guidance uses an engineer’s rough estimates for sound timber floors, which go by tank size. If your tank is heavier than usual for its size, the guidance treats it as a larger one. It cannot replace an inspection of your floor.",
      bed: "Substrate depth",
      rock: "Dry rock and wood",
      stand: "Stand",
      floor: "floor",
      floors: {
        slab: "Concrete on the ground",
        timber: "Timber, ground floor",
        upstairs: "Timber, upstairs or old house",
      },
      status: {
        fine: "Usually fine",
        "place-well": "Place it with care",
        "get-advice": "Get advice first",
      },
      sentence: (people: string, perArea: string) =>
        `The load under the tank is ${perArea}. For comparison, the equivalent number of adults standing together is about ${people}.`,
      perArea: (kg: string, lb: string, pounds: boolean) =>
        pounds ? `${lb} per square foot` : `${kg} per square metre`,
      design: (load: string) =>
        `US residential code plans living rooms for ${load} across the whole floor. Like most full tanks, yours exceeds that on its own base. The joists and the position decide what the floor can carry.`,
      advice: {
        fine: "Stand it against a wall and check that the stand is level.",
        "place-well":
          "Place your tank against a load-bearing wall, across the floor joists. Use a stand with a full base or long runners.",
        "get-advice":
          "Ask a structural engineer or an experienced builder before filling your tank, especially if the floor bounces or sags.",
      },
      rows: {
        title: "What makes up the weight",
        water: "Water",
        glass: "Tank",
        bed: "Substrate",
        rock: "Rock and wood",
        stand: "Stand",
      },
    },

    "water-change": {
      name: "Water change",
      ask: {
        share: "Change {percent} of {litres}, {every}.",
        nitrate: "Lower nitrate in {litres} from {from} to {to}, with tap water at {tap}.",
      },
      routinesNow: {
        today: "today",
        twice: "twice a week",
        weekly: "once a week",
        fortnight: "every two weeks",
      },
      method:
        "Removing a fraction of the water removes the same fraction of the nitrate. To estimate the long-term level before each change, divide the nitrate rise between changes by the fraction of water changed. Add the nitrate level in your tap water.",
      goal: "Goal",
      share: "Share of the water",
      nitrate: "Lower nitrate",
      percent: "Water to change",
      every: "how often",
      routines: {
        today: "Once, today",
        twice: "Twice a week",
        weekly: "Once a week",
        fortnight: "Every two weeks",
      },
      from: "Nitrate now",
      to: "Target nitrate",
      tap: "Tap water nitrate",
      tapHint:
        "Test your tap water once or check the nitrate reading your water company publishes.",
      figure: "water change",
      figureShare: "of the water",
      figureEach: "of the water each time",
      figureTimes: (count: number) => `per change, for ${count} changes`,
      sentence: (percent: string, litres: string, buckets: string | null) =>
        `${buckets ? `${percent} of ${litres} is about ${buckets}. ` : ""}Replace it with the same amount of treated water at the same temperature.`,
      bucketParts: [
        [1 / 4, "a quarter"],
        [1 / 3, "a third"],
        [1 / 2, "half"],
        [2 / 3, "two thirds"],
        [3 / 4, "three quarters"],
      ] as const,
      bucketPart: (part: string, size: string) => `${part} of a ${size} bucket`,
      buckets: (n: string, size: string) =>
        n === "1" ? `one ${size} bucket` : `${n} buckets of ${size}`,
      after: (volume: string, every: string) => `After that, change ${volume} ${every}.`,
      todayFirst: (volume: string) =>
        `Your last test asks for a larger change first. Change ${volume} today.`,
      drop: (depth: string) =>
        `Unplug the heater before you start. The water level will drop by about ${depth}.`,
      rows: {
        title: "Over time",
        month: "Water used per month",
        replaced: "Original water replaced (four weeks)",
        settled: "Nitrate before each change",
        settledHint: "Long-term estimate based on the animals, plants and tap water.",
      },
      high: (limit: string) =>
        `With these animals, this routine would leave nitrate above ${limit} ppm before each change. Change more water, feed less or add fast-growing plants.`,
      nitrateSentence: (from: string, to: string) =>
        `One water change of this size should lower nitrate from ${from} to ${to} ppm.`,
      steps: (count: number, days: number, from: string, to: string) =>
        `Make ${count} changes of this size, ${days === 1 ? "at least a day" : `${days} days`} apart, to lower nitrate from ${from} to about ${to} ppm. Avoid changing more than half the water at once.`,
      drifted: (limit: string) =>
        `Test ammonia, pH and KH before the first change, because the tank may have drifted far from your tap water. Above ${limit} ppm, change 30% of the water or less at a time.`,
      noNeed: "No extra change",
      noNeedFigure: "needed",
      noNeedSentence: "Nitrate is already at or below your target. Keep to your usual routine.",
      cannot: "Not possible",
      cannotFigure: "with tap water alone",
      cannotSentence: (tap: string, to: string) =>
        `Your tap water contains ${tap} ppm of nitrate, so it can’t lower the reading to ${to} ppm. Blend in reverse osmosis (RO) water, feed less or add fast-growing plants.`,
      sketch: "Front view of the tank, drawn to scale, showing how much water to remove.",
    },

    "top-up": {
      name: "Evaporation and top-up",
      ask: {
        estimate: "A surface of {lengthCm} by {widthCm}, {lid}, with the water at {temp}.",
        measured: "A surface of {lengthCm} by {widthCm} drops {drop} in {days}.",
      },
      askWater: {
        tap: "Top it up with {water} at {gh}, and change {change} of the water each week.",
        pure: "Top it up with {water}.",
      },
      watersNow: { tap: "tap water", pure: "RO or distilled water" },
      rest: "a week",
      method: (temp: string, open: string, covered: string) =>
        `In a heated room, the water level in an open tank at ${temp} drops about ${open} a day. Under a close-fitting lid, the calculator assumes ${covered}, which is an estimate and not a measurement. Warm water, dry air, fans and strong surface movement speed up evaporation. Measure the drop in your tank if you can.`,
      how: "Calculate from",
      estimate: "Tank size",
      measured: "Measured drop",
      drop: "Water level drop",
      days: "Time between readings",
      daysUnit: "days",
      water: "top-up water",
      pure: "RO or distilled",
      tap: "Tap water",
      gh: "Tap water hardness (GH)",
      change: "Weekly water change",
      sentence: (day: string, drop: string) =>
        `The tank loses about ${day} a day. Without a top-up, the water level would drop about ${drop} in a week.`,
      pureNote:
        "Minerals stay in the tank when water evaporates. Top up with reverse osmosis (RO) or distilled water without adding minerals or fertiliser.",
      tapNote: (from: string, to: string) =>
        `Minerals stay in the tank when water evaporates. With tap water top-ups, expect hardness to settle near ${to} instead of ${from}.`,
      tapEndless:
        "Change some water each week or top up with pure water. Without water changes, minerals from tap water keep building up.",
      sketch:
        "Front view of the tank, drawn to scale, showing the drop in water level after one week.",
      caption: "After one week",
    },

    hardness: {
      name: "Water hardness (GH and KH)",
      ask: "Mix {litres} of new water at {gh} and {kh}.",
      askFrom: {
        ro: "Start from {start} and raise GH with {source}.",
        tap: "Start from {start} at {tapGh} and {tapKh}, and raise GH with {source}.",
      },
      startsNow: { ro: "RO or distilled water", tap: "tap water" },
      sourcesNow: { mix: "a mineral mix", gypsum: "gypsum and Epsom salt" },
      answer: {
        of: (what: string) => `of ${what}`,
        nothing: "Use it as it is",
        nothingRest: "with nothing added",
      },
      recipe: "In the bucket",
      method: (mix: string, soda: string, volume: string) =>
        `Reverse osmosis (RO) or distilled water lowers hardness. Salts raise it. The calculation assumes ${mix} of GH mineral mix per ${volume} raises GH by 3 dGH. Check the label, as brands vary. Adding ${soda} of baking soda per ${volume} raises KH by 1 dKH.`,
      litres: "New water to mix",
      litresHint: "Mix the water in a bucket. The starting amount is for one weekly water change.",
      start: "starting water",
      ro: "RO or distilled water",
      tapGh: "Tap water GH",
      tapKh: "Tap water KH",
      gh: "Target GH",
      kh: "Target KH",
      source: "what raises GH",
      mix: "Mineral mix",
      gypsum: "Gypsum and Epsom salt",
      figures: {
        tap: "tap water",
        ro: "RO or distilled water",
        mix: "GH mineral mix",
        gypsum: "gypsum",
        epsom: "Epsom salt",
        soda: "baking soda",
      },
      sentence: (litres: string, gh: string, kh: string) =>
        `This makes ${litres} at ${gh} and ${kh}. Stir until the water clears. Test it before adding it to your tank.`,
      nothing: "Use the water as it is. It already has the hardness you want.",
      tooSoft:
        "Raise GH at least a little. Below about 1 dGH, fish lose salts faster than they can replace them.",
      noBuffer: "Test pH often. Below 1 dKH, there’s very little to keep pH from falling.",
      slowly:
        "Match your tank’s hardness first. Then change it by no more than 2 or 3 degrees a week. Changes affect animals more than the final reading.",
      gypsumNote:
        "Mix gypsum the day before you need it. It dissolves slowly. Gypsum is calcium sulphate and Epsom salt is magnesium sulphate.",
    },

    ammonia: {
      name: "Toxic ammonia",
      ask: "The test shows {total} of ammonia, at pH {ph} and {temp}.",
      method:
        "Water tests measure ammonia and ammonium together. The share in the toxic form depends on pH and temperature (Emerson 1975). The long-term limit for fish is 0.02 ppm of toxic ammonia. At about 0.05 ppm it starts to damage their gills. The advice on water changes also counts your total reading, because more of it turns toxic if pH rises.",
      total: "Total ammonia reading",
      totalHint:
        "If your kit reports NH3-N or ammonia nitrogen, multiply the reading by 1.2 before entering it.",
      ph: "pH",
      figure: "of toxic ammonia",
      status: {
        zero: "No ammonia detected",
        low: "At or below the long-term limit",
        trapped: "Avoid a large water change",
        watch: "Harmful to fish over weeks",
        act: "Change water now",
      },
      notReady: "Not safe for animals",
      sentence: (share: string, total: string, ph: string, temp: string) =>
        `At pH ${ph} and ${temp}, ${share} of the ${total} ppm reading is in the toxic form.`,
      zeroSentence: "Aim for zero ammonia. That’s the reading to expect with a working filter.",
      meter: "Toxic ammonia",
      bands: {
        low: "below the long-term limit",
        watch: "harmful over weeks",
        act: "damages gills",
      },
      rows: { title: "Toxic ammonia as pH changes" },
      atPh: (ph: string) => `pH ${ph}`,
      limit: (total: string) =>
        `At this pH and temperature, a total ammonia reading of ${total} ppm reaches the long-term limit.`,
      act: (cycling: boolean) =>
        `${changeWater(cycling)} half the water now. Use treated water at the same temperature. Stop feeding. Test again in an hour.`,
      change: (percent: string, stopFeeding: boolean) =>
        `If animals are in the tank, change ${percent} of the water today. ${stopFeeding ? "Stop feeding for a day or two" : "Feed less"}. Test again tomorrow.`,
      trapped: (cycling: boolean) =>
        `${cycling ? "If animals are in the tank, first" : "First"} add a conditioner that binds ammonia. Then make several small water changes over the day. Stop feeding.`,
      trappedWhy:
        "Tap water with a higher pH could turn much of the ammonia toxic within minutes. If fish are struggling, move them to clean water that matches the tank’s pH and temperature.",
      phAssumed:
        "Test pH too. This one is an estimate from your plan, and pH decides how much of the ammonia is toxic.",
      rising:
        "Any ammonia in an established tank is a warning, even if little is toxic now. More becomes toxic if pH rises.",
    },

    salt: {
      name: "Salt",
      ask: {
        nitrite: "{use} of {nitrite}, in {litres} of water.",
        other: "{use}, in {litres} of water.",
      },
      rest: "of plain salt",
      method: (least: string, volume: string) =>
        `Salt is about 61% chloride. For nitrite, the dose adds at least 10 ppm of chloride (10 mg per litre of water) for each ppm on your test. The smallest dose is ${least} of salt per ${volume}. Other strengths follow the health entries in the library.`,
      use: "purpose",
      uses: {
        nitrite: "Protect against nitrite",
        recovery: "Help injured fish recover",
        ich: "Treat white spot (ich)",
      },
      nitrite: "Nitrite test result",
      sentence: {
        nitrite: ({ rate, cycling }: SaltPlan) =>
          `${changeWater(cycling)} half the water first, then add the salt. At ${rate}, chloride keeps most of the nitrite out of the gills while the filter catches up. Salt does not remove nitrite.`,
        nitriteLow: ({ rate, cycling }: SaltPlan) =>
          `${changeWater(cycling)} 25% of the water today, feed less and test again tomorrow. Salt at ${rate} adds protection, but it does not remove nitrite.`,
        recovery: ({ rate }: SaltPlan) =>
          `Use ${rate} for salt-tolerant fish in a hospital tank. It eases the strain on injured fish.`,
        ich: ({ rate, warmth }: SaltPlan) =>
          `Use only in a tank without plants, shrimp or snails. Keep the salt level at ${rate} for 7 to 10 days at ${warmth}.`,
      },
      none: "No salt",
      noneFigure: "needed",
      noneSentence:
        "Your nitrite reading is zero, so there is nothing for salt to protect against.",
      rate: (g: string, gallons: boolean) => `${g} g per ${gallons ? "US gallon" : "litre"}`,
      parts: (count: number, each: string) =>
        `Divide the salt into ${count} portions of ${each}. Add one portion a day.`,
      rows: {
        after: "After a 25% water change",
        afterHint: "Replace only the salt you removed with the water. Salt does not evaporate.",
      },
      plain:
        "Use sodium chloride without additives. Weigh it. Dissolve it in tank water. Pour it in slowly over half an hour.",
      harms: (names: string) => `Salt can harm ${names}. Rely on water changes instead.`,
      sensitive: (names: string) =>
        `Treat sick fish in a separate tank. This salt level is hard on ${names}.`,
      plants: "Many plants are damaged at this strength.",
    },

    cycling: {
      name: "Fishless cycling dose",
      ask: {
        chloride: "Raise ammonia in {litres} from {now} to {target} with {source}.",
        solution: "Raise ammonia in {litres} from {now} to {target} with {source} of {percent}.",
      },
      sourcesNow: { chloride: "ammonium chloride", solution: "ammonia solution" },
      method:
        "Most home tests measure ammonia. If yours measures only the nitrogen in ammonia (NH3-N), the same reading takes 1.2 times as much ammonia. Test an hour after dosing and adjust the dose if needed.",
      target: "Raise ammonia to",
      now: "Ammonia now",
      source: "ammonia source",
      chloride: "Ammonium chloride",
      solution: "Ammonia solution",
      strength: "Solution strength",
      strengthHint:
        "Use only ammonia without perfume, dye or detergent. Household ammonia is usually 5 to 10%.",
      figure: {
        chloride: "of ammonium chloride",
        solution: (strength: string) => `of ${strength} ammonia solution`,
      },
      sentence: (litres: string, from: string, to: string) =>
        `In ${litres} of water, this dose raises ammonia from ${from} to ${to} ppm. Test again in an hour.`,
      none: "Ammonia is at or above your target. Wait until it falls below 0.5 ppm.",
      rows: {
        kh: "Carbonate hardness used",
        soda: "Baking soda to restore it",
        nitrogen: "Dose for NH3-N tests",
        nitrogenHint: "Use this dose if your kit says NH3-N or ammonia nitrogen.",
        degrees: (n: string) => `${n} dKH`,
      },
      animals:
        "Never add ammonia to a tank with animals. This tank is marked as running with animals.",
      tooMuch: "2 ppm is enough. Above 5 ppm, both groups of filter bacteria slow down.",
      ready:
        "Test ammonia and nitrite a day after each 2 ppm dose. Your filter is ready when both read zero after two doses in a row.",
    },

    dosing: {
      name: "Dosing",
      ask: "The label on {product} says {amount} {unit} for every {per} {perUnit}.",
      askWater: {
        all: "Dose {scope}, {litres} of water.",
        new: "Dose {scope} when you change {percent} of {litres}.",
      },
      productsNow: {
        conditioner: "the conditioner",
        "plant-food": "the plant food",
        medicine: "the medicine",
        other: "the bottle",
      },
      scopesNow: { all: "the whole tank", new: "only the new water" },
      rests: {
        conditioner: "of conditioner",
        "plant-food": "of plant food",
        medicine: "of medicine",
        other: "to add",
      },
      method:
        "Multiply the label dose per unit of water by the volume you’re treating. The estimate counts twenty drops as 1 ml. Droppers vary by about a third, so use a syringe when accuracy matters.",
      product: "product",
      products: {
        conditioner: "Water conditioner",
        "plant-food": "Plant food",
        medicine: "Medicine",
        other: "Something else",
      },
      amount: "Amount on label",
      unit: "dose unit",
      units: { ml: "ml", drops: "drops", g: "grams" },
      per: "For every",
      perUnit: "water unit",
      perUnits: { l: "litres", usgal: "US gallons", ukgal: "UK gallons" },
      perUnitsOne: { l: "litre", usgal: "US gallon", ukgal: "UK gallon" },
      scope: "what to dose",
      all: "The whole tank",
      new: "New water only",
      percent: "Water change size",
      drops: (n: string) => (n === "1" ? "1 drop" : `${n} drops`),
      sentence: (amount: string, per: string, litres: string) =>
        `The label gives ${amount} per ${per}. This dose treats ${litres} of water.`,
      overLabel: (amount: string, percent: string) =>
        `Using the volume on the tank label would give a dose of ${amount}. That’s ${percent} too much.`,
      rows: {
        inDrops: "Approximate number of drops",
        inMl: "Approximate volume in millilitres",
      },
      notes: {
        general:
          "If the label gives different instructions, follow them. Never double a dose to make up for a missed one.",
        conditioner:
          "If you pour tap water straight into the tank, dose for the whole tank, not only the new water.",
        plantFood: "Start at half the label rate in a tank without added CO2.",
        medicine:
          "Remove carbon from the filter first. Add an air stone. Finish the course even if your fish look well.",
        copper: (names: string) =>
          `Check the ingredients for copper. It kills ${names}. If the medicine contains copper, treat fish in a separate tank.`,
        delicate: (names: string) =>
          `${names} react badly to many medicines. Check the label for a lower dose or ask a vet who treats fish.`,
      },
    },

    co2: {
      name: "CO2 from pH and KH",
      ask: "With the lights on, pH is {ph} at {kh} and {temp}, {injected}.",
      injections: { on: "with injected CO2", off: "without injected CO2" },
      method:
        "The estimate uses pH, carbonate hardness (KH) and temperature. It assumes that only carbonates keep pH from falling and that all the acid comes from dissolved CO2. Tannins, active soil and other sources of acid can make the estimate too high.",
      ph: "pH with lights on",
      kh: "KH",
      injected: "CO2",
      figure: "of dissolved CO2",
      noKh: {
        value: "No estimate",
        figure: "with KH at zero",
        status: "Use a drop checker instead",
        sentence:
          "The calculation needs carbonate hardness, and your reading is zero. A drop checker works without it.",
      },
      doubt: {
        value: "A few ppm",
        figure: "of dissolved CO2",
        status: "pH and KH alone can’t give a reliable estimate",
        sentence: (ppm: string) =>
          `The formula gives ${ppm}, but without added CO2 you’d expect only a few ppm. Another acid is lowering pH, so pH and KH alone can’t give a reliable estimate.`,
        soil: (material: string) =>
          `${material} lowers KH and adds acids, so a high estimate is normal for this tank.`,
        tannins:
          "Tannins from wood and leaves are acidic, so a high estimate is normal for this tank.",
      },
      status: {
        natural: "Normal without injection",
        low: "Comfortable for fish",
        target: "Target range with added CO2",
        high: "Too high for sensitive fish",
        danger: "Dangerous for fish",
      },
      sentence: {
        natural:
          "A few ppm is normal without added CO2. Undemanding plants can grow slowly and steadily at this level.",
        low: "This level helps plants grow and is comfortable for fish.",
        target:
          "Watch for rapid breathing in your fish. Turn off the CO2 at night. Plants grow at their fastest in this range.",
        high: "Reduce the CO2 until pH rises a little. Sensitive fish struggle at this level.",
        danger: "Turn off the CO2 now. Add an air stone. Point the filter outlet at the surface.",
      },
      meter: "Dissolved CO2",
      bands: {
        natural: "normal without injection",
        low: "comfortable for fish",
        target: "target",
        high: "too high",
        danger: "dangerous",
      },
      rows: {
        title: "At your KH",
        aim: "pH for 20 ppm",
        limit: "pH for 30 ppm (ceiling)",
        checker: "Drop checker colour",
      },
      checker: {
        natural: "Blue",
        low: "Dark green",
        target: "Green",
        high: "Lime green",
        danger: "Yellow",
      },
      soil: (material: string) =>
        `${material} lowers KH and adds acids, so the CO2 estimate is too high. A drop checker avoids this problem.`,
      tannins:
        "Acidic tannins in this tank make the CO2 estimate too high. A drop checker avoids this problem.",
    },

    fertiliser: {
      name: "Plant fertiliser",
      ask: "{plan} in {litres}, with {hard} and a trace mix with {iron} iron.",
      plansNow: {
        ei: "The full plan for strong light and CO2",
        medium: "60% of the full plan",
        lean: "30% of the full plan",
      },
      waters: { on: "hard tap water", off: "soft tap water" },
      answer: (count: number) => `${count} doses`,
      rest: "a week",
      each: "In each dose",
      weekly: (grams: string) => `${grams} a week`,
      method:
        "The full estimative index plan adds 20 ppm of nitrate, 30 ppm of potassium, 3 ppm of phosphate, 10 ppm of magnesium and 0.5 ppm of iron each week. Lighter plans add less. Potassium from other salts reduces the amount of potassium sulphate you need.",
      plan: "plan",
      plans: {
        ei: "Full (strong light and CO2)",
        medium: "60% (medium light and CO2)",
        lean: "30% (no added CO2)",
      },
      hard: "tap water",
      hardHint:
        "At about 8 dGH or above, the plan assumes your tap water supplies enough magnesium.",
      iron: "Iron in trace mix",
      ironHint: "Check the bag. The iron content is often 6 to 7%.",
      salts: {
        potassiumNitrate: "potassium nitrate",
        monopotassiumPhosphate: "monopotassium phosphate",
        potassiumSulphate: "potassium sulphate",
        epsomSalt: "Epsom salt",
        traceMix: "trace mix",
      },
      sentence: {
        ei: "Add each amount shown three times a week. Change half the water weekly to prevent nutrients building up.",
        medium:
          "Add each amount shown three times a week. Change a third to half the water weekly.",
        lean: "Add each amount shown three times a week. Watch the new leaves for two weeks before adjusting the dose.",
      },
      separate:
        "Add the trace mix on different days from the other salts. Iron and phosphate bind together both in the bottle and in the water.",
      waste: (ppm: string) =>
        `Test nitrate before adding potassium nitrate. Leave it out if the reading is above 20 ppm. The animals already add about ${ppm} ppm of nitrate a week.`,
      scale: "Use scales that read to 0.01 g. Keep the salts away from children and pets.",
      shrimp: (names: string) => `Choose a trace mix low in copper to protect ${names}.`,
    },

    light: {
      name: "Light for plants",
      ask: {
        none: "A tank with {need}.",
        planted: "A tank of {litres} with {need}, {co2}, {fresh}.",
      },
      askLamp: "Its lamp gives {lumens}.",
      needsNow: {
        none: "no plants",
        low: "low light plants",
        medium: "medium light plants",
        high: "high light plants",
      },
      ages: {
        on: "planted in the last three weeks",
        off: "planted over three weeks ago",
      },
      rest: "a day",
      method: (depth: string) =>
        `PAR measures the light plants can use where they grow. For tanks up to ${depth} deep, lumens give a rough guide to lamp brightness. Lamps spread light differently.`,
      need: "plants",
      needs: { none: "No plants", low: "Low light", medium: "Medium light", high: "High light" },
      co2: "CO2",
      fresh: "how long it has been planted",
      tank: "Tank size",
      lumens: "Your lamp",
      lumensUnit: "lumens",
      par: (low: string, high: string) => `${low} to ${high} PAR`,
      parLabel: "at the plants",
      hours: (low: number, high: number) =>
        low === high ? `${low} hours` : `${low} to ${high} hours`,
      hoursLabel: "of light a day",
      sentence: {
        none: "Without plants, you only need the light to see your tank. Keep lighting hours short to limit algae.",
        fresh:
          "Start with fewer hours of light while new plants take root. Once new leaves appear, add half an hour a week.",
        settled:
          "Put the light on a timer. If growth is poor, adjust brightness, CO2 or nutrients before leaving the light on longer.",
      },
      rows: {
        lumens: "Suggested lamp output",
        lumensRange: (low: string, high: string) => `${low} to ${high} lumens`,
        yours: "Your lamp",
      },
      lamp: { weak: "too weak", good: "about right", strong: "bright, start at half power" },
      capped:
        "Plants that need strong light also need added CO2. Without it, light above about 50 PAR encourages algae.",
      plants: "PAR ranges for these plants",
    },

    heater: {
      name: "Heater size",
      ask: "Keep the water at {water} in a room that falls to {room} on the coldest night.",
      askTank: "The tank is {lengthCm} long, {widthCm} front to back and {heightCm} tall, {lid}.",
      method: (rise: string) =>
        `The estimate accounts for heat lost through the glass, water surface and base for each degree above room temperature. It adds enough power to warm the water by ${rise} in two hours.`,
      target: "Target water temperature",
      room: "Lowest room temperature",
      roomHint: "Use the lowest winter night temperature in the room with your tank.",
      figure: (count: number) => (count === 1 ? "heater" : "heaters"),
      size: (count: number, watts: string) => (count === 1 ? watts : `${count} \u00d7 ${watts}`),
      sentence: (hold: string, lift: string) =>
        `It takes about ${hold} to keep the water ${lift} above room temperature. The extra power warms it back up after a water change.`,
      two: "Two smaller heaters are safer than one large heater. If one fails, the other limits the damage.",
      none: "No heater",
      noneFigure: "needed",
      noneSentence:
        "Your room is already warm enough. If it gets warmer, consider a fan or chiller.",
      rows: {
        hold: "Power to maintain temperature",
        needed: "Power including reserve",
        stuck: "If one heater stays on",
      },
      controller:
        "If a heater stays on, the water could get too warm for most fish. Fit a temperature controller that cuts the power. Check the thermometer daily.",
    },

    filter: {
      name: "Filter flow",
      ask: "A {need} of {litres}.",
      askRated: "Its filter is rated at {rated}.",
      needsNow: {
        gentle: "betta, shrimp or quiet tank",
        community: "community tank",
        messy: "goldfish or large cichlid tank",
        "high-tech": "planted tank with added CO2",
        stream: "hillstream tank",
      },
      rest: "on the box",
      method:
        "Multiply tank volume by the number of times the filter should circulate that volume each hour. Sources differ on the best rate. Check how your fish and plants respond and use your water test results.",
      tank: "Tank size",
      tankHint: "Use the volume on the tank label.",
      need: "tank type",
      needs: {
        gentle: "Betta, shrimp or few fish",
        community: "Community tank",
        messy: "Goldfish or large cichlids",
        "high-tech": "Planted with added CO2",
        stream: "Hillstream fish",
      },
      rated: "Your filter’s rated flow",
      sentence: (low: string, high: string, real: string) =>
        `That’s ${low} to ${high} tank volumes per hour. With hoses and filter media in place, expect about ${real} of the flow on the box.`,
      status: {
        weak: "Your filter’s flow is low",
        good: "Your filter’s flow suits the tank",
        strong: "Your filter’s flow is higher than needed",
      },
      rows: {
        yours: "Rated turnover",
        times: (n: string) => `${n} times an hour`,
        real: "Estimated flow with filter media",
      },
      two: "On a tank this size, two medium filters are better than one large one. One keeps running if the other stops.",
    },

    electricity: {
      name: "Electricity cost",
      ask: "The water is {water} in a room of {room}. The light uses {lightW} for {hours} a day.",
      askGear:
        "The filter uses {filterW} and other equipment {otherW}. Electricity costs {price} per kWh.",
      method:
        "Heater use depends on tank size and how much warmer the water is than the room. The estimate allows for heat from pumps and lights. The wattage on the heater is its maximum. Your bill will differ, because the calculator has no measurements from your heater and uses one average room temperature for the whole year.",
      room: "Average room temperature",
      filter: "Filter or pump",
      light: "Light",
      hours: "Daily lighting time",
      hoursUnit: "hours",
      other: "Air pump and other equipment",
      price: "Price per kWh",
      priceHint:
        "Use the price on your electricity bill. Until you enter yours, this is a typical US price.",
      figure: "a month",
      sentence: (kwh: string, year: string) =>
        `The tank uses about ${kwh} kWh a month. That costs about ${year} a year.`,
      rows: {
        title: "Monthly costs",
        heater: "Heater",
        filter: "Filter",
        light: "Light",
        other: "Air pump and other equipment",
        average: (w: string) => `${w} on average`,
      },
      lid: (share: string) =>
        `By this estimate, a lid would cut the electricity your heater uses by about ${share}. Evaporation carries heat away.`,
    },

    feeding: {
      name: "Food per day",
      ask: {
        tank: (animals: string) => `${animals} at adult size.`,
        one: "{count} {stage} fish, {lengthCm} long and {build}.",
      },
      stagesNow: { adult: "adult", growing: "growing", fry: "newly hatched" },
      buildsNow: {
        slender: "slender like a tetra",
        standard: "average like a barb",
        deep: "tall like an angelfish",
        stocky: "heavy like a goldfish",
      },
      animals: (n: number) =>
        n === 1 ? "The 1 animal in the tank" : `All ${n} animals in the tank`,
      nobody: "No animals in the tank yet.",
      rest: "of dry food a day",
      method:
        "Small fish eat more for their size than large fish. The estimate uses length and body shape to work out weight. For a whole tank, it counts every animal at adult size. Watch your fish’s bellies to see if the amount suits them.",
      who: "Estimate food for",
      tank: "The whole tank",
      one: "One kind of fish",
      count: "Number of fish",
      length: "Adult length",
      lengthNow: "Current length",
      lengthNowHint: "Enter their length today. The starting figure is only an example.",
      build: "body shape",
      builds: {
        slender: "Slender, like a tetra",
        standard: "Average, like a barb",
        deep: "Tall, like an angelfish",
        stocky: "Heavy, like a goldfish",
      },
      stage: "life stage",
      stages: { adult: "Adult", growing: "Growing", fry: "Fry" },
      pinches: (n: number) => {
        if (n < 1) return "That’s less than half a small pinch.";
        return n === 1 ? "That’s about one small pinch." : `That’s about ${n} small pinches.`;
      },
      meals: {
        adult: "Split this between two meals.",
        growing: "Split this between two or three small meals.",
        fry: "Split this between three to five tiny meals.",
      },
      sentence:
        "Your fish should finish the food within two minutes. If food stays on the bottom, give a third less.",
      rows: { title: "Daily food by species" },
      missing: "No estimate",
      missingFigure: "until the library loads",
      missingSentence: "The portion depends on what each animal eats, which is in the library.",
      empty: "Choose ‘One kind of fish’ to estimate a portion, or add animals on the Stock page.",
      emptyValue: "No animals",
      emptyFigure: "to feed yet",
      bottom: (names: string) =>
        `Give ${names} their own sinking food after the lights go out. Leftovers aren’t enough.`,
      fry: "Feed fry every day without a break. Remove leftovers each day.",
    },

    units: {
      name: "Unit converter",
      ask: "Convert {kind} of {value} {from} to {to}.",
      kindsNow: {
        volume: "a volume",
        length: "a length",
        weight: "a weight",
        hardness: "a hardness",
        conductivity: "a conductivity",
      },
      method:
        "Conversions are exact except for TDS. A TDS meter estimates total dissolved solids by multiplying conductivity by a fixed factor. Most use 0.5 and some use 0.7. Check which factor your meter uses.",
      kind: "what to convert",
      kinds: {
        volume: "Volume",
        length: "Length",
        weight: "Weight",
        hardness: "Hardness",
        conductivity: "Conductivity and TDS",
      },
      value: "Amount",
      from: "starting unit",
      to: "new unit",
      swap: "Swap units",
      units: {
        l: "litres",
        ml: "millilitres",
        usgal: "US gallons",
        ukgal: "UK gallons",
        usfloz: "US fluid ounces",
        ft3: "cubic feet",
        cm: "centimetres",
        mm: "millimetres",
        m: "metres",
        in: "inches",
        ft: "feet",
        kg: "kilograms",
        g: "grams",
        lb: "pounds",
        oz: "ounces",
        deg: "degrees (dGH or dKH)",
        ppm: "ppm as calcium carbonate",
        meq: "meq/L",
        gpg: "grains per US gallon",
        fdeg: "French degrees",
        us: "µS/cm",
        ms: "mS/cm",
        tds5: "ppm TDS, 0.5 scale",
        tds7: "ppm TDS, 0.7 scale",
      },
      /** For exactly one of them. Units that read the same either way are left out. */
      unitsOne: {
        l: "litre",
        ml: "millilitre",
        usgal: "US gallon",
        ukgal: "UK gallon",
        usfloz: "US fluid ounce",
        ft3: "cubic foot",
        cm: "centimetre",
        mm: "millimetre",
        m: "metre",
        in: "inch",
        ft: "foot",
        kg: "kilogram",
        g: "gram",
        lb: "pound",
        oz: "ounce",
        deg: "degree (dGH or dKH)",
        gpg: "grain per US gallon",
        fdeg: "French degree",
      },
      rows: "All units",
      hardness: (reading: string) =>
        `For general hardness, this reading means your water is ${reading}.`,
      readings: {
        soft: "soft",
        medium: "moderately hard",
        hard: "hard",
        veryHard: "very hard",
      },
    },

    temperature: {
      name: "Temperature",
      ask: "Water at {c} or {f}.",
      rest: (other: string) => `is ${other}`,
      method:
        "To get Fahrenheit, multiply Celsius by 1.8 and add 32. Temperature ranges come from the species entries in the library.",
      c: "Celsius",
      f: "Fahrenheit",
      sentence: (count: string, total: string) =>
        `This temperature suits ${count} of the ${total} animal species in the library.`,
      general: (range: string) => `Most tropical fish are comfortable at ${range}.`,
      own: "Animals in this tank",
      known: "Well-known animals",
      fits: "comfortable",
      warm: (by: string) => `${by} too warm`,
      cold: (by: string) => `${by} too cold`,
      now: "This temperature",
      slowly: (rise: string) => `Change the water temperature by no more than ${rise} an hour.`,
    },
  },

  /** The words after each figure on the index. */
  glance: {
    volume: "of water",
    substrate: (size: string) => `of ${size}`,
    weight: "with stand",
    glass: "of glass",
    "top-up": "a week",
    hardness: (kh: string) => `and ${kh}`,
    ammonia: (ph: string) => `toxic at pH ${ph}`,
    salt: "of salt for a nitrite spike",
    saltNone: ["No salt", "at zero nitrite"],
    cycling: "of ammonium chloride",
    dosing: "to dose for",
    co2: "of dissolved CO2",
    co2None: ["A few ppm", "of dissolved CO2"],
    fertiliser: "of potassium nitrate a week",
    light: "of light a day",
    electricity: "a month",
    feeding: "of dry food a day",
    filter: "on the box",
    pair: (other: string) => `is ${other}`,
  },
} as const;
