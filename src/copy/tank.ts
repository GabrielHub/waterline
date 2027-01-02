/** Words of the tank page: the 3D view, its tools and decorate mode. */
export const tank = {
  /** The way to the shopping list, while the tank is only a plan. */
  whatToBuy: "See what to buy",

  canvas: (name: string) =>
    `${name} in 3D. Drag or press the arrow keys to look around. Scroll, pinch or press plus and minus to zoom.`,

  /** The picture in words, for people who do not see it. */
  scene: {
    substrate: (front: string, back: string) =>
      front === back
        ? `The substrate is ${front} deep.`
        : `The substrate is ${front} deep at the front and ${back} at the back.`,
    animals: (list: string) => `It holds ${list}.`,
    noAnimals: "It holds no animals yet.",
    plants: (list: string) => `Plants in the picture: ${list}.`,
    pieces: (n: number) =>
      n === 1
        ? "One stone, piece of wood or ornament."
        : `${n} stones, pieces of wood and ornaments.`,
  },

  loading: {
    title: "Filling your tank",
    now: {
      room: "Setting up the room",
      stand: "Assembling the stand and glass panels",
      ground: "Laying substrate on the tank bottom",
      items: "Placing wood, stones and plants",
      animals: "Adding the animals",
      light: "Switching on the light",
    },
    share: (percent: number) => `${percent}%`,
  },

  still: {
    "no-webgl": {
      title: "3D view unavailable",
      body: "WebGL 2 is off or missing. Your tank is drawn to scale. You can still plan, ask questions and browse the library.",
    },
    "data-saver": {
      title: "3D view off to save data",
      body: "Your browser is set to use less data. The 3D view downloads 30 to 50 MB the first time.",
    },
    failed: {
      title: "The 3D view did not load",
      body: "Reload the page to try again. Your tank is unchanged. The drawing shows it to scale.",
    },
    lost: {
      title: "The 3D view has stopped",
      body: "Your graphics card stopped drawing it. The view should return by itself. If it does not, reload the page.",
    },
    load: "Load the 3D view",
    reload: "Reload page",
    stock: "Choose animals",
    ask: "Ask a question",
  },

  missing: {
    library: "Your animals did not load. Check your connection, then try again.",
    files: "Parts of the 3D view did not load. Check your connection, then try again.",
    retry: "Try again",
  },

  intro: {
    line: "See your tank before you fill it.",
    what: "Find out which fish fit, what it costs and what to do each week.",
    plan: "Set up your tank",
    check: "Check a tank you have",
    look: "Look around this sample",
  },

  dock: {
    tools: "Tank tools",
    feed: "Feed",
    touch: "Touch",
    ink: "Ink",
    decorate: "Decorate",
    views: "View",
    camera: { orbit: "Orbit", dive: "Dive", follow: "Follow", drift: "Drift" },
    cameraHint: {
      orbit: "Look into the tank from different angles",
      dive: "Swim inside the tank",
      follow: "Stay close to one animal",
      drift: "Let the camera move on its own",
    },
    more: "More",
    photo: "Save a photo",
    photoSaving: "Saving your photo",
    photoSaved: "Photo saved",
    photoFailed: "Could not save the photo. Try again.",
    hideAll: "Hide controls",
    shortcuts: "Show keyboard shortcuts",
    lamp: "Tank light",
    sound: "Tank sounds",
    conditions: "Show estimated water conditions",
    done: "Done",
    /** In a tooltip: what a control does and the key for it. */
    withKey: (what: string, key: string) => `${what} (${key})`,
  },

  feed: {
    label: "Food",
    hint: "Tap the water to drop food.",
    hintKeys: "Tap the water or press Enter to drop food.",
    foods: {
      flakes: "Flakes",
      pellets: "Pellets",
      wafer: "Wafer",
      bloodworms: "Bloodworms",
    },
    about: {
      flakes: "Flakes float for a while, then sink slowly.",
      pellets: "Pellets sink steadily through the middle of the tank.",
      wafer: "The wafer drops straight to the bottom.",
      bloodworms: "Bloodworms drift down slowly.",
    },
    takers: {
      level: (animals: string) => `Easiest to reach for ${animals}.`,
      diet: (animals: string) => `They suit the diet of ${animals}.`,
    },
    noTakers: {
      level: "None of your fish feed at that level.",
      diet: "They are not a usual food for any of your animals.",
    },
  },

  touch: {
    hint: "Drag across the surface to make ripples. Drag across the glass to stir the water.",
    short: "Drag through the water to stir it.",
  },

  ink: {
    label: "Ink colour",
    hint: "Tap the water to add a drop of ink. It leaves no stain.",
    short: "Tap the water to add a drop of ink.",
    after: "The ink fades and leaves no stain.",
    hintKeys: "Tap the water or press Enter to add a drop of ink. It leaves no stain.",
    colours: {
      indigo: "Indigo",
      red: "Red",
      green: "Green",
      gold: "Gold",
      violet: "Violet",
    },
  },

  dive: {
    hintKeys: "Drag to look around. Swim with W, A, S and D. Use E to go up and Q to go down.",
    hintTouch: "Drag to look around. Hold a button to swim.",
    forward: "Swim forward",
    back: "Swim back",
    up: "Swim up",
    down: "Swim down",
    leave: "Leave the water",
  },

  follow: {
    change: (animal: string) => `Choose an animal to follow, now ${animal}`,
    empty: "Add an animal to follow it.",
    addAnimals: "Choose animals",
    looking: (animal: string) => `Looking for the ${animal}`,
    stop: "Stop following",
  },

  animal: {
    hunger: { full: "well fed", peckish: "could eat", hungry: "hungry" },
    state: (mood: string, hunger: string) => `${mood}, ${hunger}`,
    count: (n: number) =>
      n === 1 ? "You have one of this species" : `You have ${n} of this species`,
    follow: "Follow",
    addMore: "Add more",
    library: "View in library",
    close: "Close",
    moreLabel: (animals: string) => `${animals} to add`,
    stocked: (before: string, after: string) =>
      `Your estimated stocking level would go from ${before} to ${after}.`,
    add: (animals: string) => `Add ${animals}`,
    addAnyway: (animals: string) => `Add ${animals} anyway`,
    /** For species whose name is too long for a button. The card names them. */
    addCount: (n: number) => `Add ${n} more`,
    addCountAnyway: (n: number) => `Add ${n} more anyway`,
    added: (animals: string) => `Added ${animals}`,
    seeAll: (n: number) =>
      n === 1 ? "See 1 more issue on Stock" : `See ${n} more issues on Stock`,
  },

  ask: {
    title: "Ask about your tank",
    open: "Open Ask",
  },

  relax: {
    label: "Relax controls",
    sound: "Sound",
    volume: "Volume",
    music: "Quiet music",
    drift: "Drift",
    lamp: "Light",
    timer: "Sleep timer",
    timerOff: "Off",
    minutes: (n: number) => `${n} min`,
    left: (n: number) => (n <= 1 ? "Less than a minute left" : `${n} min left`),
    timerNote: "The light and sound fade when the timer ends.",
    asleep: "Your tank is asleep. Tap the screen, move the pointer or press any key to wake it.",
  },

  conditions: {
    title: "Show estimated water conditions",
    hint: "The forecast estimates cloudiness and algae growth using recent water tests when available.",
    off: "The view shows clear water and clean glass.",
    clear: "Clear water, clean glass.",
    basis: {
      test: (days: number) =>
        days === 0
          ? "Based on today’s water test."
          : days === 1
            ? "Based on yesterday’s water test."
            : `Based on your water test from ${days} days ago.`,
      missing: (measures: string) =>
        `It left out ${measures}, so this view takes them from the forecast.`,
      forecast:
        "This view uses the forecast alone, without a recent ammonia, nitrite or nitrate reading.",
      planned: "This is how your tank may look three months after setup.",
    },
    reasons: {
      bloom: (ammonia: string, nitrite: string) =>
        `The water looks cloudy in this view. Ammonia is ${ammonia}. Nitrite is ${nitrite}.`,
      start: "In the forecast, cloudy water clears a few days after setup.",
      green: "Light and nutrients help algae grow and turn the water green.",
      algae: "Light or nutrients your plants don’t use feed algae on the glass and stones.",
      someAlgae: "A thin film of algae is normal in an established tank.",
      tint: "Tannins from wood and leaves turn the water amber.",
    },
    measures: { ammonia: "ammonia", nitrite: "nitrite", nitrate: "nitrate" },
    reading: {
      test: (ppm: string) => `${ppm} ppm in your test`,
      forecast: (ppm: string) => `about ${ppm} ppm in the forecast`,
      untested: (ppm: string) => `untested, with about ${ppm} ppm in the forecast`,
    },
    advice: {
      ammonia: "Read about ammonia poisoning",
      nitrite: "Read about nitrite poisoning",
    },
    plan: "Log a water test",
    loading: "Estimating water conditions",
  },

  help: {
    title: "Keyboard shortcuts",
    groups: {
      tools: "Tools",
      view: "View",
      dive: "While diving",
      decorate: "While decorating",
    },
    keys: {
      feed: "Feed",
      touch: "Touch the water",
      ink: "Add a drop of ink",
      use: "Use the chosen tool",
      decorate: "Decorate",
      ask: "Ask a question",
      look: "Look around",
      zoom: "Zoom out or in",
      orbit: "Orbit the tank",
      dive: "Dive",
      follow: "Follow an animal",
      drift: "Drift",
      lamp: "Light on or off",
      sound: "Sound on or off",
      photo: "Save a photo",
      hide: "Hide all controls",
      help: "Show this list",
      leave: "Close tool or show controls",
      swim: "Swim",
      swimUpDown: "Swim up or down",
      fast: "Swim faster",
      place: "Place or select an item",
      move: "Move the selected item",
      turn: "Turn",
      size: "Shrink or enlarge",
      height: "Lower or raise",
      tilt: "Tilt left or right",
      tiltForward: "Tilt forward or back",
      copy: "Duplicate",
      remove: "Remove",
      undo: "Undo",
      redo: "Redo",
    },
    names: {
      shift: "Shift",
      ctrl: "Ctrl",
      esc: "Esc",
      del: "Delete",
      enter: "Enter",
      space: "Space",
      arrows: "Arrow keys",
      pageUp: "Page Up",
      pageDown: "Page Down",
      comma: "Comma",
      period: "Full stop",
    },
    or: "or",
    note: "Letter shortcuts pause while you type.",
  },

  decorate: {
    title: "Decorate",
    done: "Finish",
    undo: "Undo",
    redo: "Redo",
    sections: "Decoration categories",
    section: {
      scapes: "Layouts",
      plants: "Plants",
      rocks: "Rocks",
      wood: "Wood",
      ornaments: "Ornaments",
      equipment: "Equipment",
      ground: "Substrate",
      water: "Water",
      tank: "Tank",
      light: "Light",
      room: "Room",
      stand: "Stand",
    },

    hint: {
      arrange: "Tap an item in the tank to move, turn or remove it.",
      arrangeKeys: "Tap an item or press Enter to select one. Then move, turn or remove it.",
      /** One line on a phone, where the panel below already shows the name. */
      selected: "Drag to move it, or use the round handles.",
      selectedKeys: (name: string) =>
        `${name} selected. Drag or use the arrow keys to move it. Use the round handles to adjust it.`,
      empty: "Drag a piece from the shelf into the tank.",
      place: (name: string) => `${name} selected. Tap a spot in the tank.`,
      placeKeys: (name: string) =>
        `${name} selected. Tap a spot in the tank, or use the arrow keys and Enter.`,
      placeAgain: (name: string) => `${name} selected. Tap again to place a copy.`,
      placeAgainKeys: (name: string) => `${name} selected. Tap or press Enter to place a copy.`,
      stopPlacing: "Stop placing",
      sculpt: "Drag over the substrate to shape it.",
      stopSculpt: "Stop shaping",
    },

    catalogue: {
      loading: "Loading the list",
      failed: "The list did not load. Check your connection, then try again.",
      empty: "No models are available here yet. Try another category.",
      planned: "Planned but not placed",
      groups: {
        front: "Low plants for the front",
        middle: "Medium-height plants",
        back: "Tall plants for the back",
        attached: "Plants for wood and stone",
        floating: "Floating plants",
        rock: "Rocks",
        wood: "Wood",
        botanical: "Leaves, cones and pods",
        ruins: "Ruins",
        vessels: "Pots and vessels",
        shelter: "Hiding places",
        nautical: "From the sea",
        garden: "Garden stone",
        treasure: "Treasure",
        figures: "Figures",
        plants: "Silk and plastic plants",
        display: "Display pieces",
        filter: "Filters",
        heater: "Heaters",
        air: "Air stones and bars",
        co2: "Carbon dioxide (CO2)",
        test: "Measuring equipment",
        other: "Other",
      },
      tall: (height: string) => `${height} tall`,
      wide: (width: string) => `${width} wide`,
      /** Size, price and how it suits the tank, one after the other. */
      place: (name: string, ...facts: string[]) => `Place ${[name, ...facts].join(", ")}`,
      /** Under a piece: what somebody in a shop would want to know before they buy it. */
      fit: {
        over: {
          long: "Too long for this tank",
          tall: "Too tall for this tank",
          deep: "Too deep for this tank",
        },
        smaller: (size: string) => `One ${size} fits`,
        bitSmaller: "A slightly smaller one fits",
        sharp: (animals: string) => `Sharp for your ${animals}`,
        rough: (animals: string) => `Rough for your ${animals}`,
        hides: (animals: string) => `A hide for your ${animals}`,
        small: (animals: string) => `Too small to hide your ${animals}`,
      },
      search: "Search plants, stones and ornaments",
      find: "Find a piece",
      closeSearch: "Close search",
      found: (n: number) => (n === 1 ? "1 piece found" : `${n} pieces found`),
      none: (query: string) => `No piece matches “${query}”. Try a shorter or more common name.`,
    },

    offer: {
      title: "Your plan and tank differ",
      raises: (name: string) => `${name} dissolves slowly and can raise water hardness and pH.`,
      lowers: (name: string) => `Adding ${name} tints the water and may lower pH a little.`,
      raisesTogether: "These pieces dissolve slowly and can raise water hardness and pH.",
      lowersTogether: "These pieces tint the water and may lower pH a little.",
      soilLowers: (name: string) =>
        `${name} lowers pH and carbonate hardness during the first few months.`,
      sandRaises: (name: string) => `${name} raises water hardness and pH.`,
      substrate: (name: string) => `Your plan uses a different substrate. Switch to ${name}?`,
      plant: (name: string, n: number) => `Add ${n === 1 ? "" : `${n} `}${name} to your plan?`,
      plantMore: (name: string, n: number) => `${name} is in your plan. Add ${n} more?`,
      plantEffect:
        "Updating adds it to your plant list and costs. Otherwise it stays in this view only.",
      gearEffect:
        "Updating changes your equipment and costs. Otherwise it stays in this view only.",
      heater: "Add a heater to your plan?",
      airStone: "Add an air stone to your plan?",
      filter: (name: string) =>
        `Your plan uses a different filter type. Switch to the type shown here (${name})?`,
      change: {
        ph: (from: string, to: string) => `pH changing from ${from} to ${to}`,
        gh: (from: string, to: string) => `general hardness rising from ${from} to ${to}`,
        kh: (from: string, to: string) => `carbonate hardness rising from ${from} to ${to}`,
        tint: "a light amber tint",
      },
      estimate: (changes: string) => `The plan predicts ${changes}.`,
      measured: "Test your water again in two weeks. Your plan uses your test results.",
      small: "The estimated change is too small to measure.",
      update: "Update your plan",
      updated: "Plan updated",
      dismiss: "Keep current plan",
      close: "Close",
      scape: {
        plants: "Replace your plan’s plant list with this layout’s list?",
        withSubstrate: "Replace the plants and substrate in your plan with those from this layout?",
      },
      bareScape: {
        plants: "This layout has no plants. Remove the plants from your plan?",
        withSubstrate:
          "This layout has no plants. Remove the plants from your plan and switch to this substrate?",
      },
      openPlan: "Open your plan",
    },

    selected: {
      title: "Selected item",
      similar: "Shown with a similar plant",
      turn: "Turn",
      size: "Size",
      height: "Height above the substrate",
      tiltSide: "Tilt left or right",
      tiltFront: "Tilt forward or back",
      degrees: (n: number) => `${n}°`,
      percent: (n: number) => `${n}%`,
      duplicate: "Duplicate",
      remove: "Remove",
      adjust: "Fine-tune",
      /** Followed by the first step or two from the library. */
      before: "Before it goes in the water",
      price: (range: string) => `Usually ${range} at this size`,
      placedSmaller: (size: string) => `Placed at ${size}, the largest that fits`,
      back: "Return to list",
      dragTurn: "Turn. Drag around the ring or use the arrow keys.",
      dragSize: "Resize. Drag towards or away from the centre, or use the arrow keys.",
      dragHeight: "Adjust height. Drag up or down, or use the arrow keys.",
      dragTilt: "Tilt. Drag or use the arrow keys.",
    },

    scapes: {
      intro:
        "A layout replaces your wood, rocks, plants and ornaments. It also sets the substrate, background and water tint. You can undo the change.",
      use: (name: string) => `Use the ${name} layout`,
      placed: (name: string) => `Applied the ${name} layout`,
      loading: "Loading the plant list",
      clear: "Clear plants and decorations",
      cleared: "Cleared plants and decorations. Equipment stays in place.",
      list: {
        nature: { name: "Nature", line: "Spider wood on grey stone, with one open side" },
        iwagumi: { name: "Iwagumi", line: "Five stones and a low green carpet" },
        jungle: { name: "Jungle", line: "Driftwood beneath dense, tall plants" },
        blackwater: { name: "Blackwater", line: "Dark wood, pale sand and tea-coloured water" },
        ruins: { name: "Sunken ruins", line: "Broken columns and terracotta among ferns" },
        riftlake: { name: "Rift lake", line: "A limestone wall with caves and no plants" },
        dutch: { name: "Dutch garden", line: "Rows of stem plants, no wood or stone" },
        quiet: { name: "Quiet pebbles", line: "Smooth stones, one piece of wood, open sand" },
      },
    },

    ground: {
      material: "Substrate (sand, gravel or soil)",
      front: "Depth at the front",
      back: "Depth at the back",
      shape: "Shape by hand",
      raise: "Raise",
      lower: "Lower",
      smooth: "Smooth",
      off: "Off",
      brush: "Brush size",
      level: "Reset substrate shape",
      names: {
        "aqua-soil": "Planting soil",
        "natural-sand": "Natural sand",
        "black-sand": "Black sand",
        "river-gravel": "River gravel",
        "white-aragonite": "White aragonite",
      },
    },

    water: {
      tint: "Water tint",
      clear: "Clear",
      tea: "Dark tea",
      tints: ["Clear", "Pale straw", "Amber", "Strong tea", "Dark tea"],
      tintNote:
        "Tannins from wood and leaves turn the water amber. Fish from blackwater rivers like this tinted water.",
    },

    tank: {
      frame: "Frame",
      frames: { rimless: "None", black: "Black", brass: "Brass", oak: "Oak" },
      glass: "Glass",
      glasses: { standard: "Standard", "low-iron": "Extra clear", acrylic: "Acrylic" },
      glassNote: {
        standard: "Slightly green at the edges.",
        "low-iron": "Low-iron glass without the green tint.",
        acrylic: "Lightweight and very clear, but scratches easily.",
      },
      lid: "Lid",
      lidNote: "Keeps fish from jumping out and slows evaporation.",
      back: "Background",
      backs: {
        clear: "Clear",
        black: "Black",
        white: "White",
        frosted: "Frosted",
        "blue-gradient": "Blue",
        material: "Material",
      },
      backMaterial: "Background material",
      size: "Change tank size on Plan",
    },

    light: {
      on: "Light on",
      style: "Lamp",
      styles: {
        slim: "Slim black bar",
        wood: "Walnut bar",
        "pendant-brass": "Brass pendants",
        "pendant-black": "Black pendants",
      },
      brightness: "Brightness",
      colour: "Colour temperature",
      kelvin: (k: number) => `${k} K`,
      warm: "Warm",
      cool: "Cool",
    },

    room: {
      time: "Time of day",
      times: { day: "Day", evening: "Evening", night: "Night" },
      place: "Room",
      loading: "Loading the rooms",
      none: "No rooms are available here yet.",
      failed: "The rooms did not load. Check your connection, then try again.",
      matchStand: (material: string) => `Use ${material} for the stand`,
    },

    stand: {
      style: "Shape",
      styles: { cabinet: "Cabinet", antique: "Antique", frame: "Open frame", plinth: "Plinth" },
      body: "Stand material",
      top: "Shelves and top",
      accent: "Handles and fittings",
      frame: "Frame",
      groups: { wood: "Wood", stone: "Marble and stone", metal: "Metal", other: "Other" },
      of: (what: string, group: string) => `${what}: ${group.toLowerCase()}`,
    },
  },
} as const;
